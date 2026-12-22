use crate::pcb_router::{FootprintInput, RatsnestEdge, TraceOut};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct DrcInput {
    #[serde(rename = "boardWidthMm")]
    pub board_width_mm: f64,
    #[serde(rename = "boardHeightMm")]
    pub board_height_mm: f64,
    #[serde(rename = "clearanceMm")]
    pub clearance_mm: f64,
    #[serde(default)]
    pub footprints: Vec<FootprintInput>,
    #[serde(default)]
    pub traces: Vec<TraceOut>,
    #[serde(default)]
    pub ratsnest: Vec<RatsnestEdge>,
}

#[derive(Debug, Serialize)]
pub struct DrcIssueOut {
    pub id: String,
    pub severity: String,
    pub code: String,
    pub message: String,
    #[serde(rename = "xMm")]
    pub x_mm: Option<f64>,
    #[serde(rename = "yMm")]
    pub y_mm: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct DrcOutput {
    pub issues: Vec<DrcIssueOut>,
}

pub fn run_drc(input: &DrcInput) -> DrcOutput {
    let mut issues = Vec::new();

    // Unrouted net check
    if !input.ratsnest.is_empty() && input.traces.is_empty() {
        issues.push(DrcIssueOut {
            id: "drc_unrouted_all".into(),
            severity: "error".into(),
            code: "UNROUTED_NET".into(),
            message: format!("{} connection(s) unrouted. Run Auto-Route.", input.ratsnest.len()),
            x_mm: None,
            y_mm: None,
        });
    }

    // Board-edge clearance check
    for fp in &input.footprints {
        let left = fp.x_mm - fp.width_mm / 2.0;
        let right = fp.x_mm + fp.width_mm / 2.0;
        let top = fp.y_mm - fp.depth_mm / 2.0;
        let bottom = fp.y_mm + fp.depth_mm / 2.0;
        if left < input.clearance_mm
            || right > input.board_width_mm - input.clearance_mm
            || top < input.clearance_mm
            || bottom > input.board_height_mm - input.clearance_mm
        {
            issues.push(DrcIssueOut {
                id: format!("drc_edge_{}", fp.part_id),
                severity: "warning".into(),
                code: "BOARD_EDGE".into(),
                message: format!("{} violates {:.2}mm board-edge clearance.", fp.ref_des, input.clearance_mm),
                x_mm: Some(fp.x_mm),
                y_mm: Some(fp.y_mm),
            });
        }
    }

    // Trace-to-trace proximity check on same layer for distinct nets
    for i in 0..input.traces.len() {
        for j in (i + 1)..input.traces.len() {
            let a = &input.traces[i];
            let b = &input.traces[j];
            if a.layer != b.layer || a.net_name == b.net_name {
                continue;
            }
            let min_req = (a.width_mm + b.width_mm) / 2.0 + input.clearance_mm;
            'pair: for pa in &a.points {
                for pb in &b.points {
                    let dist = ((pa.x_mm - pb.x_mm).powi(2) + (pa.y_mm - pb.y_mm).powi(2)).sqrt();
                    if dist < min_req {
                        issues.push(DrcIssueOut {
                            id: format!("drc_clr_{}_{}", i, j),
                            severity: "error".into(),
                            code: "TRACE_CLEARANCE".into(),
                            message: format!(
                                "Trace {} too close to {} on {} ({:.2}mm < {:.2}mm).",
                                a.net_name, b.net_name, a.layer, dist, min_req
                            ),
                            x_mm: Some((pa.x_mm + pb.x_mm) / 2.0),
                            y_mm: Some((pa.y_mm + pb.y_mm) / 2.0),
                        });
                        break 'pair;
                    }
                }
            }
        }
    }

    DrcOutput { issues }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pcb_router::PointMm;

    #[test]
    fn drc_passes_when_clear() {
        let input = DrcInput {
            board_width_mm: 100.0,
            board_height_mm: 80.0,
            clearance_mm: 0.25,
            footprints: vec![],
            traces: vec![
                TraceOut { id: "t1".into(), net_name: "A".into(), layer: "top".into(), width_mm: 0.4, points: vec![PointMm { x_mm: 10.0, y_mm: 10.0 }] },
                TraceOut { id: "t2".into(), net_name: "B".into(), layer: "top".into(), width_mm: 0.4, points: vec![PointMm { x_mm: 20.0, y_mm: 10.0 }] },
            ],
            ratsnest: vec![],
        };
        assert!(run_drc(&input).issues.is_empty());
    }

    #[test]
    fn drc_flags_trace_clearance_violation() {
        let input = DrcInput {
            board_width_mm: 100.0,
            board_height_mm: 80.0,
            clearance_mm: 0.5,
            footprints: vec![],
            traces: vec![
                TraceOut { id: "t1".into(), net_name: "A".into(), layer: "top".into(), width_mm: 0.4, points: vec![PointMm { x_mm: 10.0, y_mm: 10.0 }] },
                TraceOut { id: "t2".into(), net_name: "B".into(), layer: "top".into(), width_mm: 0.4, points: vec![PointMm { x_mm: 10.2, y_mm: 10.0 }] },
            ],
            ratsnest: vec![],
        };
        let out = run_drc(&input);
        assert_eq!(out.issues.len(), 1);
        assert_eq!(out.issues[0].code, "TRACE_CLEARANCE");
    }
}
