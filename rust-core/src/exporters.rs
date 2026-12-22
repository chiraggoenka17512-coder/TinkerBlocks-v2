use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Deserialize)]
pub struct ExportPad {
    pub label: String,
    #[serde(rename = "netName")]
    pub net_name: Option<String>,
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "drillMm")]
    pub drill_mm: f64,
}

#[derive(Debug, Deserialize)]
pub struct ExportFootprint {
    #[serde(rename = "refDes")]
    pub ref_des: String,
    pub kind: String,
    #[serde(rename = "packageName")]
    pub package_name: String,
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "widthMm")]
    pub width_mm: f64,
    #[serde(rename = "depthMm")]
    pub depth_mm: f64,
    #[serde(rename = "rotationDeg", default)]
    pub rotation_deg: f64,
    #[serde(rename = "absPads", default)]
    pub abs_pads: Vec<ExportPad>,
}

#[derive(Debug, Deserialize)]
pub struct ExportPt {
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
}

#[derive(Debug, Deserialize)]
pub struct ExportTrace {
    pub id: String,
    #[serde(rename = "netName")]
    pub net_name: String,
    pub layer: String,
    #[serde(rename = "widthMm")]
    pub width_mm: f64,
    #[serde(default)]
    pub points: Vec<ExportPt>,
}

#[derive(Debug, Deserialize)]
pub struct ExportHole {
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "drillMm")]
    pub drill_mm: f64,
}

#[derive(Debug, Deserialize)]
pub struct ExportPcb {
    #[serde(rename = "boardWidthMm")]
    pub board_width_mm: f64,
    #[serde(rename = "boardHeightMm")]
    pub board_height_mm: f64,
    #[serde(default)]
    pub footprints: Vec<ExportFootprint>,
    #[serde(default)]
    pub traces: Vec<ExportTrace>,
    #[serde(rename = "mountingHolesMm", default)]
    pub mounting_holes_mm: Vec<ExportHole>,
}

#[derive(Debug, Deserialize)]
pub struct GerberBundleInput {
    #[serde(rename = "projectTitle")]
    pub project_title: String,
    pub pcb: ExportPcb,
}

#[derive(Debug, Serialize)]
pub struct EasyEdaOut {
    #[serde(rename = "editorVersion")]
    pub editor_version: String,
    pub title: String,
    pub units: String,
    #[serde(rename = "conversionFactor")]
    pub conversion_factor: String,
    pub canvas: serde_json::Value,
    pub tracks: Vec<serde_json::Value>,
    pub footprints: Vec<serde_json::Value>,
}

fn fmt_gerber_mm(mm: f64) -> i64 {
    (mm * 10000.0).round() as i64
}

pub fn mm_to_10mil(mm: f64) -> f64 {
    ((mm / 0.254) * 100.0).round() / 100.0
}

pub fn generate_gerber_bundle(input: &GerberBundleInput) -> HashMap<String, String> {
    let mut files = HashMap::new();
    let pcb = &input.pcb;

    let make_header = |layer: &str| {
        format!(
            "G04 TinkerBlocks Rust/WASM Gerber RS-274X - {}*\nG04 Project: {}*\n%FSLAX44Y44*%\n%MOMM*%\n%ADD10C,0.4000*%\n%ADD11C,1.7000*%\nD10*\n",
            layer, input.project_title
        )
    };

    for (fname, layer_key, label) in [
        ("Gerber_TopLayer.GTL", "top", "Top Copper (F.Cu)"),
        ("Gerber_BottomLayer.GBL", "bottom", "Bottom Copper (B.Cu)"),
    ] {
        let mut s = make_header(label);
        for tr in &pcb.traces {
            if tr.layer != layer_key || tr.points.len() < 2 {
                continue;
            }
            s.push_str(&format!(
                "X{}Y{}D02*\n",
                fmt_gerber_mm(tr.points[0].x_mm),
                fmt_gerber_mm(tr.points[0].y_mm)
            ));
            for p in &tr.points[1..] {
                s.push_str(&format!("X{}Y{}D01*\n", fmt_gerber_mm(p.x_mm), fmt_gerber_mm(p.y_mm)));
            }
        }
        s.push_str("D11*\n");
        for fp in &pcb.footprints {
            for pad in &fp.abs_pads {
                s.push_str(&format!("X{}Y{}D03*\n", fmt_gerber_mm(pad.x_mm), fmt_gerber_mm(pad.y_mm)));
            }
        }
        s.push_str("M02*\n");
        files.insert(fname.into(), s);
    }

    let outline = format!(
        "{}X0Y0D02*\nX{}Y0D01*\nX{}Y{}D01*\nX0Y{}D01*\nX0Y0D01*\nM02*\n",
        make_header("Board Outline"),
        fmt_gerber_mm(pcb.board_width_mm),
        fmt_gerber_mm(pcb.board_width_mm),
        fmt_gerber_mm(pcb.board_height_mm),
        fmt_gerber_mm(pcb.board_height_mm),
    );
    files.insert("Gerber_BoardOutlineLayer.GKO".into(), outline);

    let mut drill = String::from("M48\nMETRIC,TZ\nT1C0.90\nT2C3.20\n%\nG90\nT1\n");
    for fp in &pcb.footprints {
        for pad in &fp.abs_pads {
            if pad.drill_mm > 0.0 {
                drill.push_str(&format!("X{:.3}Y{:.3}\n", pad.x_mm, pad.y_mm));
            }
        }
    }
    drill.push_str("T2\n");
    for h in &pcb.mounting_holes_mm {
        drill.push_str(&format!("X{:.3}Y{:.3}\n", h.x_mm, h.y_mm));
    }
    drill.push_str("M30\n");
    files.insert("Drill_PTH_Through.DRL".into(), drill);

    files
}

pub fn generate_easyeda_json(input: &GerberBundleInput) -> String {
    let pcb = &input.pcb;
    let footprints: Vec<serde_json::Value> = pcb
        .footprints
        .iter()
        .map(|fp| {
            serde_json::json!({
                "refDes": fp.ref_des,
                "package": fp.package_name,
                "x": mm_to_10mil(fp.x_mm),
                "y": mm_to_10mil(fp.y_mm),
                "width": mm_to_10mil(fp.width_mm),
                "height": mm_to_10mil(fp.depth_mm),
            })
        })
        .collect();
    let tracks: Vec<serde_json::Value> = pcb
        .traces
        .iter()
        .map(|t| {
            let pts: Vec<[f64; 2]> = t.points.iter().map(|p| [mm_to_10mil(p.x_mm), mm_to_10mil(p.y_mm)]).collect();
            serde_json::json!({
                "id": t.id,
                "net": t.net_name,
                "layer": if t.layer == "top" { 1 } else { 2 },
                "width": mm_to_10mil(t.width_mm),
                "points": pts,
            })
        })
        .collect();

    let out = EasyEdaOut {
        editor_version: "6.5.39".into(),
        title: input.project_title.clone(),
        units: "10mil".into(),
        conversion_factor: "mm / 0.254".into(),
        canvas: serde_json::json!({
            "width": mm_to_10mil(pcb.board_width_mm),
            "height": mm_to_10mil(pcb.board_height_mm),
        }),
        tracks,
        footprints,
    };

    serde_json::to_string_pretty(&out).unwrap_or_else(|_| "{}".into())
}

/// Validates a binary STL byte buffer (80-byte header + u32 triangle count + 50 bytes/tri).
pub fn validate_binary_stl(bytes: &[u8]) -> bool {
    if bytes.len() < 84 {
        return false;
    }
    let tri_count = u32::from_le_bytes([bytes[80], bytes[81], bytes[82], bytes[83]]) as usize;
    tri_count > 0 && bytes.len() == 84 + tri_count * 50
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_mm_to_10mil_accurately() {
        assert!((mm_to_10mil(2.54) - 10.0).abs() < 0.01);
        assert!((mm_to_10mil(25.4) - 100.0).abs() < 0.01);
    }

    #[test]
    fn generates_valid_gerber_and_drill_files() {
        let input = GerberBundleInput {
            project_title: "TestBoard".into(),
            pcb: ExportPcb {
                board_width_mm: 50.0,
                board_height_mm: 40.0,
                footprints: vec![],
                traces: vec![],
                mounting_holes_mm: vec![ExportHole { x_mm: 4.0, y_mm: 4.0, drill_mm: 3.2 }],
            },
        };
        let bundle = generate_gerber_bundle(&input);
        assert!(bundle.contains_key("Gerber_TopLayer.GTL"));
        assert!(bundle.contains_key("Gerber_BoardOutlineLayer.GKO"));
        assert!(bundle.contains_key("Drill_PTH_Through.DRL"));
        assert!(bundle["Gerber_BoardOutlineLayer.GKO"].contains("M02*"));
    }

    #[test]
    fn validates_binary_stl_buffer() {
        let mut buf = vec![0u8; 84 + 50];
        buf[80] = 1; // 1 triangle
        assert!(validate_binary_stl(&buf));
        assert!(!validate_binary_stl(&[0u8; 10]));
    }
}
