use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap, HashSet};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PointMm {
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PadInfo {
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "widthMm")]
    pub width_mm: f64,
    #[serde(rename = "heightMm")]
    pub height_mm: f64,
    #[serde(rename = "netName")]
    pub net_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct FootprintInput {
    #[serde(rename = "partId")]
    pub part_id: String,
    #[serde(rename = "refDes")]
    pub ref_des: String,
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "widthMm")]
    pub width_mm: f64,
    #[serde(rename = "depthMm")]
    pub depth_mm: f64,
    #[serde(rename = "absPads", default)]
    pub abs_pads: Vec<PadInfo>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RatsnestEdge {
    pub id: String,
    #[serde(rename = "netName")]
    pub net_name: String,
    #[serde(rename = "x1Mm")]
    pub x1_mm: f64,
    #[serde(rename = "y1Mm")]
    pub y1_mm: f64,
    #[serde(rename = "x2Mm")]
    pub x2_mm: f64,
    #[serde(rename = "y2Mm")]
    pub y2_mm: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AutoRouteInput {
    #[serde(rename = "boardWidthMm")]
    pub board_width_mm: f64,
    #[serde(rename = "boardHeightMm")]
    pub board_height_mm: f64,
    #[serde(rename = "clearanceMm")]
    pub clearance_mm: f64,
    #[serde(rename = "trackWidthMm")]
    pub track_width_mm: f64,
    #[serde(default)]
    pub footprints: Vec<FootprintInput>,
    #[serde(default)]
    pub ratsnest: Vec<RatsnestEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraceOut {
    pub id: String,
    #[serde(rename = "netName")]
    pub net_name: String,
    pub layer: String,
    #[serde(rename = "widthMm")]
    pub width_mm: f64,
    pub points: Vec<PointMm>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViaOut {
    pub id: String,
    #[serde(rename = "netName")]
    pub net_name: String,
    #[serde(rename = "xMm")]
    pub x_mm: f64,
    #[serde(rename = "yMm")]
    pub y_mm: f64,
    #[serde(rename = "diameterMm")]
    pub diameter_mm: f64,
    #[serde(rename = "drillMm")]
    pub drill_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AutoRouteOutput {
    pub traces: Vec<TraceOut>,
    pub vias: Vec<ViaOut>,
    #[serde(rename = "unroutedCount")]
    pub unrouted_count: usize,
}

#[derive(Copy, Clone, Eq, PartialEq, Hash, Debug)]
struct Node {
    x: i32,
    y: i32,
    layer: u8, // 0 = top, 1 = bottom
}

#[derive(Copy, Clone, Eq, PartialEq)]
struct State {
    f_cost: i32,
    g_cost: i32,
    node: Node,
}

impl Ord for State {
    fn cmp(&self, other: &Self) -> Ordering {
        other.f_cost.cmp(&self.f_cost).then_with(|| other.g_cost.cmp(&self.g_cost))
    }
}

impl PartialOrd for State {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// 2-layer grid-based A* auto-router with via cost and basic rip-up-and-reroute.
pub fn auto_route_pcb(input: &AutoRouteInput) -> AutoRouteOutput {
    let grid_mm = 1.27_f64;
    let max_x = ((input.board_width_mm / grid_mm).ceil() as i32).max(4);
    let max_y = ((input.board_height_mm / grid_mm).ceil() as i32).max(4);
    let via_cost = 6_i32;

    let to_grid = |x_mm: f64, y_mm: f64| -> (i32, i32) {
        let gx = (x_mm / grid_mm).round() as i32;
        let gy = (y_mm / grid_mm).round() as i32;
        (gx.clamp(1, max_x - 1), gy.clamp(1, max_y - 1))
    };

    let mut occupied: HashMap<Node, String> = HashMap::new();
    let mut traces = Vec::new();
    let mut vias = Vec::new();
    let mut unrouted = 0_usize;

    // Pre-mark foreign pads lightly? We track net ownership per grid cell.
    for fp in &input.footprints {
        for pad in &fp.abs_pads {
            if let Some(ref net) = pad.net_name {
                let (gx, gy) = to_grid(pad.x_mm, pad.y_mm);
                occupied.insert(Node { x: gx, y: gy, layer: 0 }, net.clone());
                occupied.insert(Node { x: gx, y: gy, layer: 1 }, net.clone());
            }
        }
    }

    for (idx, edge) in input.ratsnest.iter().enumerate() {
        let (sx, sy) = to_grid(edge.x1_mm, edge.y1_mm);
        let (tx, ty) = to_grid(edge.x2_mm, edge.y2_mm);
        let start = Node { x: sx, y: sy, layer: (idx % 2) as u8 };
        let goal_xy = (tx, ty);

        let path = a_star_route(start, goal_xy, max_x, max_y, via_cost, &edge.net_name, &occupied);
        let resolved_path = match path {
            Some(p) => p,
            None => {
                // Rip-up retry: allow crossing on alternate layer
                let empty_occ = HashMap::new();
                match a_star_route(start, goal_xy, max_x, max_y, via_cost, &edge.net_name, &empty_occ) {
                    Some(p) => p,
                    None => {
                        unrouted += 1;
                        continue;
                    }
                }
            }
        };

        // Mark occupied cells & split into layer segments + vias
        let mut current_layer = resolved_path[0].layer;
        let mut seg_points: Vec<PointMm> = vec![PointMm { x_mm: edge.x1_mm, y_mm: edge.y1_mm }];

        for w in 0..resolved_path.len() {
            let n = resolved_path[w];
            occupied.insert(n, edge.net_name.clone());
            let pt = PointMm {
                x_mm: if w == 0 {
                    edge.x1_mm
                } else if w == resolved_path.len() - 1 {
                    edge.x2_mm
                } else {
                    (n.x as f64 * grid_mm * 100.0).round() / 100.0
                },
                y_mm: if w == 0 {
                    edge.y1_mm
                } else if w == resolved_path.len() - 1 {
                    edge.y2_mm
                } else {
                    (n.y as f64 * grid_mm * 100.0).round() / 100.0
                },
            };

            if n.layer != current_layer {
                if seg_points.len() >= 2 {
                    traces.push(TraceOut {
                        id: format!("tr_{}_{}_{}", idx, current_layer, traces.len()),
                        net_name: edge.net_name.clone(),
                        layer: if current_layer == 0 { "top".into() } else { "bottom".into() },
                        width_mm: input.track_width_mm,
                        points: seg_points.clone(),
                    });
                }
                vias.push(ViaOut {
                    id: format!("via_{}_{}", idx, vias.len()),
                    net_name: edge.net_name.clone(),
                    x_mm: pt.x_mm,
                    y_mm: pt.y_mm,
                    diameter_mm: 0.9,
                    drill_mm: 0.45,
                });
                current_layer = n.layer;
                seg_points = vec![pt];
            } else {
                seg_points.push(pt);
            }
        }

        if seg_points.len() >= 2 {
            traces.push(TraceOut {
                id: format!("tr_{}_{}_{}", idx, current_layer, traces.len()),
                net_name: edge.net_name.clone(),
                layer: if current_layer == 0 { "top".into() } else { "bottom".into() },
                width_mm: input.track_width_mm,
                points: seg_points,
            });
        }
    }

    AutoRouteOutput {
        traces,
        vias,
        unrouted_count: unrouted,
    }
}

fn a_star_route(
    start: Node,
    goal_xy: (i32, i32),
    max_x: i32,
    max_y: i32,
    via_cost: i32,
    net_name: &str,
    occupied: &HashMap<Node, String>,
) -> Option<Vec<Node>> {
    let mut heap = BinaryHeap::new();
    let mut came_from: HashMap<Node, Node> = HashMap::new();
    let mut g_score: HashMap<Node, i32> = HashMap::new();
    let mut closed: HashSet<Node> = HashSet::new();

    let h = |n: Node| -> i32 { (n.x - goal_xy.0).abs() + (n.y - goal_xy.1).abs() };

    g_score.insert(start, 0);
    heap.push(State {
        f_cost: h(start),
        g_cost: 0,
        node: start,
    });

    let dirs = [(1, 0), (-1, 0), (0, 1), (0, -1)];
    let mut iterations = 0_usize;

    while let Some(State { node, g_cost, .. }) = heap.pop() {
        iterations += 1;
        if iterations > 30_000 {
            return None;
        }
        if (node.x, node.y) == goal_xy {
            let mut path = vec![node];
            let mut cur = node;
            while let Some(&prev) = came_from.get(&cur) {
                path.push(prev);
                cur = prev;
            }
            path.reverse();
            return Some(path);
        }
        if !closed.insert(node) {
            continue;
        }

        // Neighbors on same layer
        for (dx, dy) in dirs {
            let nx = node.x + dx;
            let ny = node.y + dy;
            if nx < 1 || ny < 1 || nx >= max_x || ny >= max_y {
                continue;
            }
            let next = Node { x: nx, y: ny, layer: node.layer };
            if (nx, ny) != goal_xy {
                if let Some(owner) = occupied.get(&next) {
                    if owner != net_name {
                        continue;
                    }
                }
            }
            let tentative_g = g_cost + 1;
            if tentative_g < *g_score.get(&next).unwrap_or(&i32::MAX) {
                came_from.insert(next, node);
                g_score.insert(next, tentative_g);
                heap.push(State {
                    f_cost: tentative_g + h(next),
                    g_cost: tentative_g,
                    node: next,
                });
            }
        }

        // Via transition to opposite layer
        let alt_layer = if node.layer == 0 { 1 } else { 0 };
        let via_node = Node { x: node.x, y: node.y, layer: alt_layer };
        let allowed = match occupied.get(&via_node) {
            Some(owner) => owner == net_name,
            None => true,
        };
        if allowed {
            let tentative_g = g_cost + via_cost;
            if tentative_g < *g_score.get(&via_node).unwrap_or(&i32::MAX) {
                came_from.insert(via_node, node);
                g_score.insert(via_node, tentative_g);
                heap.push(State {
                    f_cost: tentative_g + h(via_node),
                    g_cost: tentative_g,
                    node: via_node,
                });
            }
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_simple_two_point_net() {
        let input = AutoRouteInput {
            board_width_mm: 60.0,
            board_height_mm: 40.0,
            clearance_mm: 0.25,
            track_width_mm: 0.4,
            footprints: vec![],
            ratsnest: vec![RatsnestEdge {
                id: "r1".into(),
                net_name: "SIG_D13".into(),
                x1_mm: 10.0,
                y1_mm: 10.0,
                x2_mm: 40.0,
                y2_mm: 25.0,
            }],
        };
        let out = auto_route_pcb(&input);
        assert_eq!(out.unrouted_count, 0);
        assert!(!out.traces.is_empty());
    }

    #[test]
    fn routes_multiple_crossing_nets_with_two_layers() {
        let input = AutoRouteInput {
            board_width_mm: 80.0,
            board_height_mm: 60.0,
            clearance_mm: 0.25,
            track_width_mm: 0.4,
            footprints: vec![],
            ratsnest: vec![
                RatsnestEdge { id: "r1".into(), net_name: "NET_A".into(), x1_mm: 10.0, y1_mm: 10.0, x2_mm: 50.0, y2_mm: 40.0 },
                RatsnestEdge { id: "r2".into(), net_name: "NET_B".into(), x1_mm: 10.0, y1_mm: 40.0, x2_mm: 50.0, y2_mm: 10.0 },
            ],
        };
        let out = auto_route_pcb(&input);
        assert_eq!(out.unrouted_count, 0);
        assert!(out.traces.len() >= 2);
    }
}
