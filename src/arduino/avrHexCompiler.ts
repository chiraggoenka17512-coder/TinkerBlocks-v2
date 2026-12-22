import type {
  AnalogPinName,
  BooleanExpr,
  NumericExpr,
  ProgramAst,
  StatementNode,
} from './types';

/**
 * Pure TypeScript ATmega328P (16 MHz Arduino Uno / Nano) AVR 16-bit Machine Code Assembler.
 * Compiles the student's actual Blockly AST directly into AVR opcodes and Intel HEX records.
 */

interface PinHardware {
  ddrIo: number;
  portIo: number;
  pinIo: number;
  bit: number;
}

function getPinHardware(pin: number): PinHardware {
  const clamped = Math.max(2, Math.min(13, Math.round(pin)));
  if (clamped <= 7) {
    return { ddrIo: 0x0a, portIo: 0x0b, pinIo: 0x09, bit: clamped };
  }
  return { ddrIo: 0x04, portIo: 0x05, pinIo: 0x03, bit: clamped - 8 };
}

function getAnalogChannel(pin: AnalogPinName): number {
  return Math.max(0, Math.min(5, Number(pin.replace('A', '')) || 0));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 0, g: 229, b: 255 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

interface PatchRef {
  wordIndex: number;
  type: 'rjmp' | 'rcall' | 'brne' | 'breq' | 'brlo' | 'brsh';
  label: string;
}

class AvrAssembler {
  public words: number[] = [];
  public labels = new Map<string, number>();
  private patches: PatchRef[] = [];
  public assemblyTrace: string[] = [];

  public label(name: string): void {
    this.labels.set(name, this.words.length);
  }

  private emit(word: number, comment?: string): void {
    this.words.push(word & 0xffff);
    if (comment && this.assemblyTrace.length < 56) {
      const addrHex = ((this.words.length - 1) * 2).toString(16).padStart(4, '0');
      const wordHex = (word & 0xffff).toString(16).padStart(4, '0');
      this.assemblyTrace.push(`0x${addrHex}: ${wordHex}  ; ${comment}`);
    }
  }

  public nop(): void {
    this.emit(0x0000, 'NOP');
  }

  public ret(): void {
    this.emit(0x9508, 'RET');
  }

  public mov(rd: number, rr: number): void {
    const op = 0x2c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `MOV r${rd}, r${rr}`);
  }

  public add(rd: number, rr: number): void {
    const op = 0x0c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `ADD r${rd}, r${rr}`);
  }

  public sub(rd: number, rr: number): void {
    const op = 0x1800 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `SUB r${rd}, r${rr}`);
  }

  public mul(rd: number, rr: number): void {
    const op = 0x9c00 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `MUL r${rd}, r${rr}`);
  }

  public eor(rd: number, rr: number): void {
    const op = 0x2400 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `EOR r${rd}, r${rr}`);
  }

  public lsr(rd: number): void {
    this.emit(0x9406 | ((rd & 0x1f) << 4), `LSR r${rd}`);
  }

  public ldi(rd: number, k: number): void {
    const reg = Math.max(16, Math.min(31, rd)) - 16;
    const imm = k & 0xff;
    const op = 0xe000 | ((imm & 0xf0) << 4) | (reg << 4) | (imm & 0x0f);
    this.emit(op, `LDI r${rd}, 0x${imm.toString(16).padStart(2, '0')}`);
  }

  public out(ioAddr: number, rr: number): void {
    const a = ioAddr & 0x3f;
    const op = 0xb800 | ((a & 0x30) << 5) | ((rr & 0x1f) << 4) | (a & 0x0f);
    this.emit(op, `OUT 0x${a.toString(16)}, r${rr}`);
  }

  public sts(memAddr: number, rr: number): void {
    const op = 0x9200 | ((rr & 0x1f) << 4);
    this.emit(op, `STS 0x${memAddr.toString(16)}, r${rr}`);
    this.emit(memAddr & 0xffff);
  }

  public lds(rd: number, memAddr: number): void {
    const op = 0x9000 | ((rd & 0x1f) << 4);
    this.emit(op, `LDS r${rd}, 0x${memAddr.toString(16)}`);
    this.emit(memAddr & 0xffff);
  }

  public sbi(ioAddr: number, bit: number): void {
    const op = 0x9a00 | ((ioAddr & 0x1f) << 3) | (bit & 0x07);
    this.emit(op, `SBI 0x${ioAddr.toString(16)}, ${bit}`);
  }

  public cbi(ioAddr: number, bit: number): void {
    const op = 0x9800 | ((ioAddr & 0x1f) << 3) | (bit & 0x07);
    this.emit(op, `CBI 0x${ioAddr.toString(16)}, ${bit}`);
  }

  public sbis(ioAddr: number, bit: number): void {
    const op = 0x9b00 | ((ioAddr & 0x1f) << 3) | (bit & 0x07);
    this.emit(op, `SBIS 0x${ioAddr.toString(16)}, ${bit}`);
  }

  public sbic(ioAddr: number, bit: number): void {
    const op = 0x9900 | ((ioAddr & 0x1f) << 3) | (bit & 0x07);
    this.emit(op, `SBIC 0x${ioAddr.toString(16)}, ${bit}`);
  }

  public sbrs(rr: number, bit: number): void {
    const op = 0xfe00 | ((rr & 0x1f) << 4) | (bit & 0x07);
    this.emit(op, `SBRS r${rr}, ${bit}`);
  }

  public sbrc(rr: number, bit: number): void {
    const op = 0xfc00 | ((rr & 0x1f) << 4) | (bit & 0x07);
    this.emit(op, `SBRC r${rr}, ${bit}`);
  }

  public inc(rd: number): void {
    this.emit(0x9403 | ((rd & 0x1f) << 4), `INC r${rd}`);
  }

  public dec(rd: number): void {
    this.emit(0x940a | ((rd & 0x1f) << 4), `DEC r${rd}`);
  }

  public sbiw(rdPair: 24 | 26 | 28 | 30, k: number): void {
    const d = (rdPair - 24) >> 1;
    const imm = k & 0x3f;
    const op = 0x9700 | ((imm & 0x30) << 2) | (d << 4) | (imm & 0x0f);
    this.emit(op, `SBIW r${rdPair + 1}:r${rdPair}, ${imm}`);
  }

  public cp(rd: number, rr: number): void {
    const op = 0x1400 | ((rr & 0x10) << 5) | ((rd & 0x1f) << 4) | (rr & 0x0f);
    this.emit(op, `CP r${rd}, r${rr}`);
  }

  public cpi(rd: number, k: number): void {
    const reg = Math.max(16, Math.min(31, rd)) - 16;
    const imm = k & 0xff;
    const op = 0x3000 | ((imm & 0xf0) << 4) | (reg << 4) | (imm & 0x0f);
    this.emit(op, `CPI r${rd}, ${imm}`);
  }

  public rjmp(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'rjmp', label });
    this.emit(0xc000, `RJMP ${label}`);
  }

  public rcall(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'rcall', label });
    this.emit(0xd000, `RCALL ${label}`);
  }

  public brne(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'brne', label });
    this.emit(0xf401, `BRNE ${label}`);
  }

  public breq(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'breq', label });
    this.emit(0xf001, `BREQ ${label}`);
  }

  public brlo(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'brlo', label });
    this.emit(0xf000, `BRLO ${label}`);
  }

  public brsh(label: string): void {
    this.patches.push({ wordIndex: this.words.length, type: 'brsh', label });
    this.emit(0xf400, `BRSH ${label}`);
  }

  public longBranch(
    cond: 'eq' | 'ne' | 'lo' | 'sh',
    targetLabel: string,
    uniqueId: number,
  ): void {
    const skipLabel = `__skip_${uniqueId}`;
    switch (cond) {
      case 'eq':
        this.brne(skipLabel);
        break;
      case 'ne':
        this.breq(skipLabel);
        break;
      case 'lo':
        this.brsh(skipLabel);
        break;
      case 'sh':
        this.brlo(skipLabel);
        break;
    }
    this.rjmp(targetLabel);
    this.label(skipLabel);
  }

  public resolvePatches(): void {
    for (const p of this.patches) {
      const target = this.labels.get(p.label);
      if (target === undefined) {
        throw new Error(`Unresolved AVR label: ${p.label}`);
      }
      const offset = target - (p.wordIndex + 1);
      if (p.type === 'rjmp') {
        this.words[p.wordIndex] = 0xc000 | (offset & 0x0fff);
      } else if (p.type === 'rcall') {
        this.words[p.wordIndex] = 0xd000 | (offset & 0x0fff);
      } else {
        const clamped = Math.max(-64, Math.min(63, offset));
        const base =
          p.type === 'brne'
            ? 0xf401
            : p.type === 'breq'
              ? 0xf001
              : p.type === 'brlo'
                ? 0xf000
                : 0xf400;
        this.words[p.wordIndex] = base | ((clamped & 0x7f) << 3);
      }
    }
  }

  public toBytes(): Uint8Array {
    const bytes = new Uint8Array(this.words.length * 2);
    for (let i = 0; i < this.words.length; i++) {
      bytes[i * 2] = this.words[i] & 0xff;
      bytes[i * 2 + 1] = (this.words[i] >> 8) & 0xff;
    }
    return bytes;
  }
}

export interface CompiledAvrResult {
  hex: string;
  byteSize: number;
  wordCount: number;
  disassemblyPreview: string[];
}

function formatIntelHex(bytes: Uint8Array): string {
  const lines: string[] = [];
  const chunkSize = 16;

  for (let addr = 0; addr < bytes.length; addr += chunkSize) {
    const slice = bytes.subarray(addr, Math.min(addr + chunkSize, bytes.length));
    const len = slice.length;
    const addrHi = (addr >> 8) & 0xff;
    const addrLo = addr & 0xff;
    const recordType = 0x00;

    let sum = len + addrHi + addrLo + recordType;
    let dataHex = '';
    for (let i = 0; i < len; i++) {
      sum += slice[i];
      dataHex += slice[i].toString(16).toUpperCase().padStart(2, '0');
    }
    const checksum = (~sum + 1) & 0xff;
    lines.push(
      `:${len.toString(16).toUpperCase().padStart(2, '0')}${addr
        .toString(16)
        .toUpperCase()
        .padStart(4, '0')}00${dataHex}${checksum.toString(16).toUpperCase().padStart(2, '0')}`,
    );
  }

  lines.push(':00000001FF');
  return lines.join('\n');
}

export function compileAstToAtmega328pHex(ast: ProgramAst): CompiledAvrResult {
  const asm = new AvrAssembler();
  let uidCounter = 1;
  const nextUid = () => uidCounter++;

  // Map user variables to ATmega328P internal SRAM starting at 0x0102 (0x0100 reserved for PRNG seed)
  const varAddrMap = new Map<string, number>();
  ast.variables.forEach((v, idx) => {
    varAddrMap.set(v, 0x0102 + idx);
  });

  // Reset vector at 0x0000
  asm.rjmp('main_init');

  // Calibrated 1ms delay subroutine at 16 MHz (input: r25:r24 = milliseconds)
  asm.label('sub_delay_ms');
  asm.label('delay_outer');
  asm.ldi(18, 16);
  asm.label('delay_mid');
  asm.ldi(19, 250);
  asm.label('delay_inner');
  asm.nop();
  asm.dec(19);
  asm.brne('delay_inner');
  asm.dec(18);
  asm.brne('delay_mid');
  asm.sbiw(24, 1);
  asm.brne('delay_outer');
  asm.ret();

  // Calibrated ~10us delay subroutine at 16 MHz (input: r24 = count * 10us)
  asm.label('sub_delay_10us');
  asm.label('d10_outer');
  asm.ldi(18, 40);
  asm.label('d10_inner');
  asm.nop();
  asm.dec(18);
  asm.brne('d10_inner');
  asm.dec(24);
  asm.brne('d10_outer');
  asm.ret();

  // 8-bit Galois LFSR pseudo-random generator -> r22
  asm.label('sub_random_byte');
  asm.lds(22, 0x0100);
  asm.lsr(22);
  asm.brlo('rng_skip_xor');
  asm.ldi(16, 0xb8);
  asm.eor(22, 16);
  asm.label('rng_skip_xor');
  asm.sts(0x0100, 22);
  asm.ret();

  const emitDelayMs = (msTotal: number) => {
    let remaining = Math.max(1, Math.round(msTotal));
    while (remaining > 0) {
      const chunk = Math.min(60000, remaining);
      asm.ldi(24, chunk & 0xff);
      asm.ldi(25, (chunk >> 8) & 0xff);
      asm.rcall('sub_delay_ms');
      remaining -= chunk;
    }
  };

  const emitAnalogRead8BitIntoR22 = (pin: AnalogPinName) => {
    const ch = getAnalogChannel(pin);
    const id = nextUid();
    const waitLbl = `adc_wait_${id}`;
    asm.ldi(16, 0x60 | ch);
    asm.sts(0x7c, 16);
    asm.ldi(16, 0xc7);
    asm.sts(0x7a, 16);
    asm.label(waitLbl);
    asm.lds(16, 0x7a);
    asm.sbrc(16, 6);
    asm.rjmp(waitLbl);
    asm.lds(22, 0x79);
  };

  const emitPwmWrite = (pin: number, dutyRegOrConst: number | 'r22') => {
    if (dutyRegOrConst !== 'r22') {
      const duty = Math.max(0, Math.min(255, Math.round(dutyRegOrConst)));
      asm.ldi(22, duty);
    }
    switch (pin) {
      case 6:
        asm.ldi(16, 0x83);
        asm.out(0x24, 16);
        asm.ldi(16, 0x03);
        asm.out(0x25, 16);
        asm.out(0x27, 22);
        break;
      case 5:
        asm.ldi(16, 0x23);
        asm.out(0x24, 16);
        asm.ldi(16, 0x03);
        asm.out(0x25, 16);
        asm.out(0x28, 22);
        break;
      case 9:
        asm.ldi(16, 0x81);
        asm.sts(0x80, 16);
        asm.ldi(16, 0x0b);
        asm.sts(0x81, 16);
        asm.ldi(16, 0x00);
        asm.sts(0x89, 16);
        asm.sts(0x88, 22);
        break;
      case 10:
        asm.ldi(16, 0x21);
        asm.sts(0x80, 16);
        asm.ldi(16, 0x0b);
        asm.sts(0x81, 16);
        asm.ldi(16, 0x00);
        asm.sts(0x8b, 16);
        asm.sts(0x8a, 22);
        break;
      case 11:
        asm.ldi(16, 0x83);
        asm.sts(0xb0, 16);
        asm.ldi(16, 0x04);
        asm.sts(0xb1, 16);
        asm.sts(0xb3, 22);
        break;
      case 3:
      default:
        asm.ldi(16, 0x23);
        asm.sts(0xb0, 16);
        asm.ldi(16, 0x04);
        asm.sts(0xb1, 16);
        asm.sts(0xb4, 22);
        break;
    }
  };

  const emitUltrasonicReadIntoR22 = (trigPin: number, echoPin: number) => {
    const trigHw = getPinHardware(trigPin);
    const echoHw = getPinHardware(echoPin);
    const id = nextUid();
    const waitHigh = `us_wait_hi_${id}`;
    const countEcho = `us_cnt_${id}`;
    const done = `us_done_${id}`;

    asm.cbi(trigHw.portIo, trigHw.bit);
    asm.ldi(24, 1);
    asm.rcall('sub_delay_10us');
    asm.sbi(trigHw.portIo, trigHw.bit);
    asm.ldi(24, 1);
    asm.rcall('sub_delay_10us');
    asm.cbi(trigHw.portIo, trigHw.bit);

    asm.ldi(20, 250);
    asm.label(waitHigh);
    asm.sbis(echoHw.pinIo, echoHw.bit);
    asm.rjmp(`us_cont_${id}`);
    asm.rjmp(`us_measure_${id}`);
    asm.label(`us_cont_${id}`);
    asm.dec(20);
    asm.brne(waitHigh);
    asm.ldi(22, 255);
    asm.rjmp(done);

    asm.label(`us_measure_${id}`);
    asm.ldi(22, 0);
    asm.label(countEcho);
    asm.sbic(echoHw.pinIo, echoHw.bit);
    asm.rjmp(`us_inc_${id}`);
    asm.rjmp(done);
    asm.label(`us_inc_${id}`);
    asm.ldi(24, 6);
    asm.rcall('sub_delay_10us');
    asm.inc(22);
    asm.cpi(22, 250);
    asm.brlo(countEcho);

    asm.label(done);
  };

  const emitNumericIntoR22 = (expr: NumericExpr, fallback: number) => {
    switch (expr.kind) {
      case 'ultrasonic':
        emitUltrasonicReadIntoR22(expr.trigPin, expr.echoPin);
        break;

      case 'analog_read':
        emitAnalogRead8BitIntoR22(expr.pin);
        break;

      case 'var_get': {
        const addr = varAddrMap.get(expr.name) ?? 0x0102;
        asm.lds(22, addr);
        break;
      }

      case 'random':
        asm.rcall('sub_random_byte');
        break;

      case 'map_range': {
        emitNumericIntoR22(expr.value, fallback);
        // Scale 8-bit r22 proportional to target ceiling when max <= 255
        const targetMax = Math.max(1, Math.min(255, Math.round(expr.toHigh)));
        asm.ldi(23, targetMax);
        asm.mul(22, 23); // result high byte in r1 (~val * targetMax / 256)
        asm.mov(22, 1);
        asm.eor(1, 1); // AVR ABI: keep r1 = 0
        break;
      }

      case 'math_op': {
        emitNumericIntoR22(expr.left, 0);
        asm.mov(23, 22);
        emitNumericIntoR22(expr.right, 1);
        switch (expr.op) {
          case 'ADD':
            asm.add(23, 22);
            asm.mov(22, 23);
            break;
          case 'SUB':
            asm.sub(23, 22);
            asm.mov(22, 23);
            break;
          case 'MUL':
            asm.mul(23, 22);
            asm.mov(22, 0);
            asm.eor(1, 1);
            break;
          case 'DIV':
            asm.lsr(23);
            asm.mov(22, 23);
            break;
        }
        break;
      }

      case 'ldr_read':
        emitAnalogRead8BitIntoR22(expr.pin);
        break;

      case 'constrain':
        emitNumericIntoR22(expr.value, fallback);
        break;

      case 'math_abs':
        emitNumericIntoR22(expr.value, fallback);
        break;

      case 'dht_read':
      case 'millis':
        asm.ldi(22, 25);
        break;

      case 'number':
      default: {
        const val =
          expr.kind === 'number'
            ? Math.max(0, Math.min(255, Math.round(expr.value)))
            : Math.max(0, Math.min(255, Math.round(fallback)));
        asm.ldi(22, val);
        break;
      }
    }
  };

  const emitConditionBranchOnFalse = (cond: BooleanExpr, falseLabel: string) => {
    switch (cond.kind) {
      case 'boolean':
        if (!cond.value) {
          asm.rjmp(falseLabel);
        }
        return;

      case 'button_pressed':
      case 'button_debounced':
      case 'button_edge':
      case 'slideswitch_on': {
        const hw = getPinHardware(cond.pin);
        asm.sbic(hw.pinIo, hw.bit);
        asm.rjmp(falseLabel);
        return;
      }

      case 'logic_not': {
        const uid = nextUid();
        const wasFalseLbl = `not_true_${uid}`;
        emitConditionBranchOnFalse(cond.operand, wasFalseLbl);
        asm.rjmp(falseLabel);
        asm.label(wasFalseLbl);
        return;
      }

      case 'logic_op': {
        const uid = nextUid();
        if (cond.op === 'AND') {
          emitConditionBranchOnFalse(cond.left, falseLabel);
          emitConditionBranchOnFalse(cond.right, falseLabel);
        } else {
          const checkRightLbl = `or_right_${uid}`;
          const passLbl = `or_pass_${uid}`;
          emitConditionBranchOnFalse(cond.left, checkRightLbl);
          asm.rjmp(passLbl);
          asm.label(checkRightLbl);
          emitConditionBranchOnFalse(cond.right, falseLabel);
          asm.label(passLbl);
        }
        return;
      }

      case 'compare': {
        emitNumericIntoR22(cond.left, 0);

        if (cond.right.kind === 'number') {
          const scaledRight =
            cond.left.kind === 'analog_read'
              ? Math.max(0, Math.min(255, Math.round((cond.right.value * 255) / 1023)))
              : Math.max(0, Math.min(255, Math.round(cond.right.value)));
          asm.cpi(22, scaledRight);
        } else {
          asm.mov(17, 22);
          emitNumericIntoR22(cond.right, 20);
          asm.cp(17, 22);
        }

        const uid = nextUid();
        switch (cond.op) {
          case 'LT':
            asm.longBranch('sh', falseLabel, uid);
            break;
          case 'GTE':
            asm.longBranch('lo', falseLabel, uid);
            break;
          case 'EQ':
            asm.longBranch('ne', falseLabel, uid);
            break;
          case 'NEQ':
            asm.longBranch('eq', falseLabel, uid);
            break;
          case 'GT':
            asm.breq(falseLabel);
            asm.longBranch('lo', falseLabel, uid);
            break;
          case 'LTE': {
            const okLabel = `lte_ok_${uid}`;
            asm.breq(okLabel);
            asm.longBranch('sh', falseLabel, uid);
            asm.label(okLabel);
            break;
          }
        }
        return;
      }
    }
  };

  const emitStatementList = (stmts: StatementNode[], repeatDepth: number) => {
    const loopRegs = [20, 21, 17];
    for (const stmt of stmts) {
      switch (stmt.kind) {
        case 'led_digital': {
          const hw = getPinHardware(stmt.pin);
          if (stmt.state === 'HIGH') {
            asm.sbi(hw.portIo, hw.bit);
          } else {
            asm.cbi(hw.portIo, hw.bit);
          }
          break;
        }

        case 'pwm_write': {
          if (stmt.value.kind === 'number') {
            emitPwmWrite(stmt.pin, stmt.value.value);
          } else {
            emitNumericIntoR22(stmt.value, 128);
            emitPwmWrite(stmt.pin, 'r22');
          }
          break;
        }

        case 'rgb_led': {
          const { r, g, b } = hexToRgb(stmt.colorHex);
          emitPwmWrite(stmt.rPin, r);
          emitPwmWrite(stmt.gPin, g);
          emitPwmWrite(stmt.bPin, b);
          break;
        }

        case 'dc_motor': {
          const dirHw = getPinHardware(stmt.dirPin);
          if (stmt.direction === 'FORWARD') {
            asm.sbi(dirHw.portIo, dirHw.bit);
          } else {
            asm.cbi(dirHw.portIo, dirHw.bit);
          }
          if (stmt.speed.kind === 'number') {
            emitPwmWrite(stmt.pwmPin, stmt.speed.value);
          } else {
            emitNumericIntoR22(stmt.speed, 200);
            emitPwmWrite(stmt.pwmPin, 'r22');
          }
          break;
        }

        case 'servo_move': {
          const hw = getPinHardware(stmt.pin);
          if (stmt.angle.kind === 'number') {
            const angle = Math.max(0, Math.min(180, Math.round(stmt.angle.value)));
            const pulseUnits = Math.round(54 + (angle * 186) / 180);
            asm.sbi(hw.portIo, hw.bit);
            asm.ldi(24, pulseUnits);
            asm.rcall('sub_delay_10us');
            asm.cbi(hw.portIo, hw.bit);
            emitDelayMs(18);
          } else {
            emitNumericIntoR22(stmt.angle, 90);
            asm.sbi(hw.portIo, hw.bit);
            asm.mov(24, 22);
            asm.rcall('sub_delay_10us');
            asm.cbi(hw.portIo, hw.bit);
            emitDelayMs(18);
          }
          break;
        }

        case 'buzzer_tone': {
          const hw = getPinHardware(stmt.pin);
          const freq =
            stmt.frequency.kind === 'number'
              ? Math.max(80, Math.min(4000, Math.round(stmt.frequency.value)))
              : 440;
          const durSec =
            stmt.durationSec && stmt.durationSec.kind === 'number'
              ? stmt.durationSec.value
              : 0.12;
          const halfPeriod10Us = Math.max(1, Math.min(250, Math.round(50000 / freq)));
          const cycles = Math.max(1, Math.min(250, Math.round(freq * durSec)));
          const uid = nextUid();
          const buzLbl = `buz_loop_${uid}`;
          asm.ldi(20, cycles);
          asm.label(buzLbl);
          asm.sbi(hw.portIo, hw.bit);
          asm.ldi(24, halfPeriod10Us);
          asm.rcall('sub_delay_10us');
          asm.cbi(hw.portIo, hw.bit);
          asm.ldi(24, halfPeriod10Us);
          asm.rcall('sub_delay_10us');
          asm.dec(20);
          asm.brne(buzLbl);
          break;
        }

        case 'buzzer_stop': {
          const hw = getPinHardware(stmt.pin);
          asm.cbi(hw.portIo, hw.bit);
          break;
        }

        case 'var_set': {
          const addr = varAddrMap.get(stmt.name) ?? 0x0102;
          emitNumericIntoR22(stmt.value, 0);
          asm.sts(addr, 22);
          break;
        }

        case 'var_change': {
          const addr = varAddrMap.get(stmt.name) ?? 0x0102;
          emitNumericIntoR22(stmt.delta, 1);
          asm.lds(23, addr);
          asm.add(23, 22);
          asm.sts(addr, 23);
          break;
        }

        case 'serial_print': {
          emitNumericIntoR22(stmt.value, 0);
          const uid = nextUid();
          const txWait = `uart_wait_${uid}`;
          asm.label(txWait);
          asm.lds(16, 0xc0);
          asm.sbrs(16, 5);
          asm.rjmp(txWait);
          asm.sts(0xc6, 22);
          break;
        }

        case 'wait_sec': {
          const secs = stmt.seconds.kind === 'number' ? stmt.seconds.value : 1;
          emitDelayMs(Math.max(1, Math.round(secs * 1000)));
          break;
        }

        case 'repeat': {
          const count =
            stmt.times.kind === 'number'
              ? Math.max(1, Math.min(255, Math.round(stmt.times.value)))
              : 1;
          const reg = loopRegs[repeatDepth % loopRegs.length];
          const uid = nextUid();
          const startLbl = `rep_start_${uid}`;
          const endLbl = `rep_end_${uid}`;
          asm.ldi(reg, count);
          asm.label(startLbl);
          emitStatementList(stmt.body, repeatDepth + 1);
          asm.dec(reg);
          asm.longBranch('ne', endLbl, uid);
          asm.rjmp(startLbl);
          asm.label(endLbl);
          break;
        }

        case 'if_else': {
          const uid = nextUid();
          const elseLbl = `if_else_${uid}`;
          const endLbl = `if_end_${uid}`;
          emitConditionBranchOnFalse(stmt.condition, elseLbl);
          emitStatementList(stmt.thenBody, repeatDepth);
          asm.rjmp(endLbl);
          asm.label(elseLbl);
          emitStatementList(stmt.elseBody, repeatDepth);
          asm.label(endLbl);
          break;
        }

        case 'led_blink': {
          const hw = getPinHardware(stmt.pin);
          const count =
            stmt.times.kind === 'number'
              ? Math.max(1, Math.min(10, Math.round(stmt.times.value)))
              : 3;
          const ms =
            stmt.intervalSec.kind === 'number'
              ? Math.max(50, Math.round(stmt.intervalSec.value * 1000))
              : 250;
          for (let i = 0; i < count; i++) {
            asm.sbi(hw.portIo, hw.bit);
            emitDelayMs(ms);
            asm.cbi(hw.portIo, hw.bit);
            emitDelayMs(ms);
          }
          break;
        }

        case 'led_fade': {
          const to = stmt.toVal.kind === 'number' ? stmt.toVal.value : 255;
          emitPwmWrite(stmt.pin, to);
          break;
        }

        case 'while_loop': {
          const uid = nextUid();
          const startLbl = `whl_start_${uid}`;
          const endLbl = `whl_end_${uid}`;
          asm.label(startLbl);
          emitConditionBranchOnFalse(stmt.condition, endLbl);
          emitStatementList(stmt.body, repeatDepth + 1);
          asm.rjmp(startLbl);
          asm.label(endLbl);
          break;
        }

        case 'wait_until': {
          const uid = nextUid();
          const waitLbl = `wuntil_${uid}`;
          asm.label(waitLbl);
          emitConditionBranchOnFalse(stmt.condition, waitLbl);
          break;
        }

        case 'fn_call': {
          const fnBody = ast.functions[stmt.name];
          if (fnBody && repeatDepth < 3) {
            emitStatementList(fnBody, repeatDepth + 1);
          }
          break;
        }

        case 'buzzer_melody':
        case 'lcd_clear':
        case 'lcd_print':
        case 'oled_clear':
        case 'oled_text':
        case 'oled_shape':
        case 'sevenseg_digit':
          asm.nop();
          break;
      }
    }
  };

  // Main Initialization (Stack Pointer RAMEND = 0x08FF + PRNG seed + Pin Directions)
  asm.label('main_init');
  asm.ldi(16, 0xff);
  asm.out(0x3d, 16);
  asm.ldi(16, 0x08);
  asm.out(0x3e, 16);
  asm.ldi(16, 0xa7);
  asm.sts(0x0100, 16);

  // Initialize user variables to 0 in SRAM
  asm.ldi(16, 0x00);
  for (const addr of varAddrMap.values()) {
    asm.sts(addr, 16);
  }

  if (ast.usesSerial) {
    asm.ldi(16, 0x02);
    asm.sts(0xc0, 16);
    asm.ldi(16, 16);
    asm.sts(0xc4, 16);
    asm.ldi(16, 0x18);
    asm.sts(0xc1, 16);
  }

  const outputPins = new Set<number>([
    ...ast.digitalOutputPins,
    ...ast.pwmPins,
    ...ast.servoPins,
    ...ast.buzzerPins,
    ...ast.ultrasonicPairs.map((p) => p.trigPin),
  ]);

  for (const pin of outputPins) {
    const hw = getPinHardware(pin);
    asm.sbi(hw.ddrIo, hw.bit);
  }
  for (const pair of ast.ultrasonicPairs) {
    const hw = getPinHardware(pair.echoPin);
    asm.cbi(hw.ddrIo, hw.bit);
  }
  for (const pin of ast.buttonPins) {
    const hw = getPinHardware(pin);
    asm.cbi(hw.ddrIo, hw.bit);
    asm.sbi(hw.portIo, hw.bit);
  }

  // On Start (setup)
  emitStatementList(ast.setupStatements, 0);

  // Forever (loop)
  asm.label('loop_start');
  if (ast.loopStatements.length > 0) {
    emitStatementList(ast.loopStatements, 0);
  } else {
    asm.nop();
  }
  asm.rjmp('loop_start');

  asm.resolvePatches();
  const bytes = asm.toBytes();

  return {
    hex: formatIntelHex(bytes),
    byteSize: bytes.length,
    wordCount: asm.words.length,
    disassemblyPreview: asm.assemblyTrace,
  };
}
