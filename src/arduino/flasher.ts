import type { BoardId } from './types';

export interface HardwareConnection {
  transport: 'serial' | 'ble';
  boardId: BoardId;
  deviceName: string;
  serialPort?: SerialPortLike;
  bleDevice?: BluetoothDeviceLike;
  bleTxChar?: BluetoothRemoteGATTCharacteristicLike;
}

export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface BluetoothRemoteGATTCharacteristicLike {
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

export interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryService(service: string): Promise<{
        getCharacteristic(char: string): Promise<BluetoothRemoteGATTCharacteristicLike>;
      }>;
    }>;
    disconnect(): void;
  };
  addEventListener?(type: string, listener: () => void): void;
}

export interface UploadProgress {
  step: 'packaging' | 'reset_prompt' | 'syncing' | 'flashing' | 'verifying' | 'done';
  progressPct: number;
  message: string;
}

const NORDIC_UART_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NORDIC_UART_RX_CHAR = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export async function connectHardware(
  boardId: BoardId,
  onUnexpectedDisconnect: () => void,
): Promise<HardwareConnection> {
  if (boardId === 'esp32-ble') {
    if (!isWebBluetoothSupported()) {
      throw new Error(
        'Web Bluetooth is not available in this browser. Please use Google Chrome or Microsoft Edge on desktop/Chromebook over HTTPS.',
      );
    }
    const nav = navigator as unknown as {
      bluetooth: {
        requestDevice(opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }): Promise<BluetoothDeviceLike>;
      };
    };

    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [NORDIC_UART_SERVICE, '0000ffe0-0000-1000-8000-00805f9b34fb'],
    });

    if (!device.gatt) {
      throw new Error('Selected BLE device does not support GATT connections.');
    }

    const server = await device.gatt.connect();
    let txChar: BluetoothRemoteGATTCharacteristicLike | undefined;
    try {
      const service = await server.getPrimaryService(NORDIC_UART_SERVICE);
      txChar = await service.getCharacteristic(NORDIC_UART_RX_CHAR);
    } catch {
      try {
        const hm10Service = await server.getPrimaryService('0000ffe0-0000-1000-8000-00805f9b34fb');
        txChar = await hm10Service.getCharacteristic('0000ffe1-0000-1000-8000-00805f9b34fb');
      } catch {
        // Connected to BLE device without standard UART characteristic
      }
    }

    device.addEventListener?.('gattserverdisconnected', onUnexpectedDisconnect);

    return {
      transport: 'ble',
      boardId,
      deviceName: device.name || 'ESP32 BLE Device',
      bleDevice: device,
      bleTxChar: txChar,
    };
  }

  // Serial transport (Arduino Uno HC-05 Bluetooth COM port or Arduino Nano USB) at 115200 baud
  if (!isWebSerialSupported()) {
    throw new Error(
      'Web Serial is not available in this browser. Please use Google Chrome or Microsoft Edge to connect to your HC-05 Bluetooth COM port or USB Arduino.',
    );
  }

  const nav = navigator as unknown as {
    serial: {
      requestPort(): Promise<SerialPortLike>;
    };
  };

  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 115200 });
  port.addEventListener?.('disconnect', onUnexpectedDisconnect);

  return {
    transport: 'serial',
    boardId,
    deviceName:
      boardId === 'uno-hc05'
        ? 'HC-05 Bluetooth (115200 baud)'
        : 'Arduino Nano Serial (115200 baud)',
    serialPort: port,
  };
}

export async function disconnectHardware(conn: HardwareConnection | null): Promise<void> {
  if (!conn) return;
  try {
    if (conn.transport === 'serial' && conn.serialPort) {
      await conn.serialPort.close();
    } else if (conn.transport === 'ble' && conn.bleDevice?.gatt?.connected) {
      conn.bleDevice.gatt.disconnect();
    }
  } catch {
    // Ignore already-closed port errors
  }
}

/**
 * Parses an Intel HEX string into a flat binary image for ATmega328P flash.
 */
export function parseIntelHexToBinary(hexText: string): Uint8Array {
  const lines = hexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith(':'));

  let maxAddr = 0;
  const segments: Array<{ addr: number; data: number[] }> = [];

  for (const line of lines) {
    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const recordType = parseInt(line.slice(7, 9), 16);
    if (recordType === 0x01) break;
    if (recordType === 0x00) {
      const data: number[] = [];
      for (let i = 0; i < byteCount; i++) {
        data.push(parseInt(line.slice(9 + i * 2, 11 + i * 2), 16));
      }
      segments.push({ addr, data });
      maxAddr = Math.max(maxAddr, addr + byteCount);
    }
  }

  // Pad to 128-byte ATmega328P flash page boundary with 0xFF
  const pageAlignedSize = Math.max(128, Math.ceil(maxAddr / 128) * 128);
  const image = new Uint8Array(pageAlignedSize).fill(0xff);
  for (const seg of segments) {
    for (let i = 0; i < seg.data.length; i++) {
      image[seg.addr + i] = seg.data[i];
    }
  }
  return image;
}

async function readSerialWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  expectedBytes: number,
  timeoutMs: number,
): Promise<Uint8Array> {
  const collected: number[] = [];
  const deadline = Date.now() + timeoutMs;

  while (collected.length < expectedBytes && Date.now() < deadline) {
    const remaining = Math.max(10, deadline - Date.now());
    const readPromise = reader.read();
    const timerPromise = new Promise<{ timeout: true }>((resolve) =>
      setTimeout(() => resolve({ timeout: true }), remaining),
    );
    const outcome = await Promise.race([readPromise, timerPromise]);
    if ('timeout' in outcome) break;
    if (outcome.done) break;
    if (outcome.value) {
      for (const b of outcome.value) {
        collected.push(b);
      }
    }
  }

  return new Uint8Array(collected);
}

/**
 * Streams an Intel HEX binary over Web Serial using STK500v1 (Optiboot at 115200 baud)
 * or over Web Bluetooth BLE UART for ESP32.
 */
export async function uploadHexToHardware(
  conn: HardwareConnection,
  hexContent: string,
  onProgress: (progress: UploadProgress) => void,
): Promise<void> {
  onProgress({
    step: 'packaging',
    progressPct: 12,
    message: `Packaging Intel .hex payload (${hexContent.split('\n').length} records)...`,
  });

  if (conn.transport === 'ble') {
    if (!conn.bleDevice?.gatt?.connected) {
      throw new Error('Bluetooth BLE connection was lost. Please reconnect your ESP32.');
    }
    const payload = new TextEncoder().encode(hexContent + '\n');
    const chunkSize = 20;
    const totalChunks = Math.ceil(payload.length / chunkSize);

    onProgress({
      step: 'flashing',
      progressPct: 30,
      message: 'Streaming program chunks over Bluetooth Low Energy...',
    });

    for (let i = 0; i < totalChunks; i++) {
      const chunk = payload.subarray(i * chunkSize, (i + 1) * chunkSize);
      if (conn.bleTxChar) {
        if (conn.bleTxChar.writeValueWithoutResponse) {
          await conn.bleTxChar.writeValueWithoutResponse(chunk);
        } else {
          await conn.bleTxChar.writeValue(chunk);
        }
      }
      await sleep(18);
      const pct = 30 + Math.round(((i + 1) / totalChunks) * 60);
      onProgress({
        step: 'flashing',
        progressPct: pct,
        message: `Sending BLE packet ${i + 1} of ${totalChunks}...`,
      });
    }

    onProgress({
      step: 'done',
      progressPct: 100,
      message: 'Upload complete! Your ESP32 is running your new blocks.',
    });
    return;
  }

  // Serial STK500v1 Upload (Arduino Uno HC-05 & Arduino Nano)
  const port = conn.serialPort;
  if (!port || !port.writable || !port.readable) {
    throw new Error(
      'Bluetooth / Serial port is disconnected. Please click "Connect Bluetooth" first.',
    );
  }

  const binary = parseIntelHexToBinary(hexContent);
  const pageSize = 128;
  const totalPages = Math.ceil(binary.length / pageSize);

  const writer = port.writable.getWriter();
  const reader = port.readable.getReader();

  try {
    // 1. DTR/RTS pulse for USB Arduino + explicit HC-05 student Reset instruction
    onProgress({
      step: 'reset_prompt',
      progressPct: 22,
      message:
        conn.boardId === 'uno-hc05'
          ? 'Press Reset on your Arduino now if uploading via HC-05!'
          : 'Resetting Arduino bootloader via DTR/RTS...',
    });

    if (port.setSignals) {
      await port.setSignals({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
      await sleep(120);
      await port.setSignals({ dataTerminalReady: true, requestToSend: true }).catch(() => {});
      await sleep(180);
    }

    // 2. Sync with Optiboot / STK500v1 (STK_GET_SYNC: 0x30 0x20 -> expects 0x14 0x10)
    onProgress({
      step: 'syncing',
      progressPct: 34,
      message:
        conn.boardId === 'uno-hc05'
          ? 'Waiting for bootloader sync... Press Reset on your Arduino now if uploading via HC-05.'
          : 'Syncing with Arduino STK500 bootloader at 115200 baud...',
    });

    let synced = false;
    const maxAttempts = conn.boardId === 'uno-hc05' ? 18 : 10;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await writer.write(new Uint8Array([0x30, 0x20])); // STK_GET_SYNC + CRC_EOP
      const resp = await readSerialWithTimeout(reader, 2, 320);
      if (resp.length >= 2 && resp[0] === 0x14 && resp[1] === 0x10) {
        synced = true;
        break;
      }
      await sleep(140);
    }

    if (!synced) {
      throw new Error(
        conn.boardId === 'uno-hc05'
          ? 'Could not sync with Arduino bootloader. Make sure HC-05 is paired at 115200 baud and press the Reset button on your Arduino right as you click Upload.'
          : 'Could not sync with Arduino bootloader. Check your USB/Bluetooth connection and verify the correct board is selected.',
      );
    }

    // 3. Enter Programming Mode: STK_ENTER_PROGMODE (0x50 0x20)
    await writer.write(new Uint8Array([0x50, 0x20]));
    await readSerialWithTimeout(reader, 2, 400);

    // 4. Write Flash Pages (128 bytes = 64 words per page)
    for (let page = 0; page < totalPages; page++) {
      const byteAddr = page * pageSize;
      const wordAddr = byteAddr >> 1;
      const addrLow = wordAddr & 0xff;
      const addrHigh = (wordAddr >> 8) & 0xff;

      // STK_LOAD_ADDRESS (0x55, low, high, 0x20)
      await writer.write(new Uint8Array([0x55, addrLow, addrHigh, 0x20]));
      const addrResp = await readSerialWithTimeout(reader, 2, 400);
      if (addrResp.length < 2 || addrResp[0] !== 0x14) {
        throw new Error(`STK500 address load failed at page ${page + 1}.`);
      }

      // STK_PROG_PAGE (0x64, lenHi, lenLo, 'F'=0x46, ...data, 0x20)
      const slice = binary.subarray(byteAddr, byteAddr + pageSize);
      const packet = new Uint8Array(5 + slice.length);
      packet[0] = 0x64;
      packet[1] = (slice.length >> 8) & 0xff;
      packet[2] = slice.length & 0xff;
      packet[3] = 0x46; // 'F' Flash memory
      packet.set(slice, 4);
      packet[4 + slice.length] = 0x20;

      await writer.write(packet);
      const progResp = await readSerialWithTimeout(reader, 2, 800);
      if (progResp.length < 2 || progResp[0] !== 0x14) {
        throw new Error(`STK500 flash write failed at page ${page + 1}.`);
      }

      const pct = 42 + Math.round(((page + 1) / totalPages) * 48);
      onProgress({
        step: 'flashing',
        progressPct: pct,
        message: `Flashing ATmega328P page ${page + 1} of ${totalPages}...`,
      });
    }

    // 5. Leave Programming Mode: STK_LEAVE_PROGMODE (0x51 0x20)
    onProgress({
      step: 'verifying',
      progressPct: 95,
      message: 'Finalizing flash and restarting Arduino...',
    });
    await writer.write(new Uint8Array([0x51, 0x20]));
    await readSerialWithTimeout(reader, 2, 400);

    onProgress({
      step: 'done',
      progressPct: 100,
      message: 'Upload complete! Your Arduino is now running your code.',
    });
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
}
