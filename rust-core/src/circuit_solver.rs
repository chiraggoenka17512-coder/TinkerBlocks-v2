use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Deserialize)]
pub struct ErcPin {
    #[serde(rename = "pinId")]
    pub pin_id: String,
    pub label: String,
    #[serde(rename = "netName")]
    pub net_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ErcComponent {
    pub id: String,
    #[serde(rename = "refDes")]
    pub ref_des: String,
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub pins: Vec<ErcPin>,
    #[serde(rename = "currentDrawMa", default)]
    pub current_draw_ma: f64,
}

#[derive(Debug, Deserialize)]
pub struct ErcNet {
    pub name: String,
    #[serde(rename = "isPower")]
    pub is_power: bool,
    #[serde(rename = "isGround")]
    pub is_ground: bool,
}

#[derive(Debug, Deserialize)]
pub struct ErcInput {
    #[serde(default)]
    pub components: Vec<ErcComponent>,
    #[serde(default)]
    pub nets: Vec<ErcNet>,
}

#[derive(Debug, Serialize)]
pub struct ErcIssueOut {
    pub id: String,
    pub severity: String,
    pub code: String,
    pub message: String,
    #[serde(rename = "partId")]
    pub part_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ErcOutput {
    pub issues: Vec<ErcIssueOut>,
    #[serde(rename = "totalCurrentMa")]
    pub total_current_ma: f64,
    #[serde(rename = "nodeVoltages")]
    pub node_voltages: HashMap<String, f64>,
}

/// Union-Find helper for net continuity checks.
pub struct UnionFind {
    parent: Vec<usize>,
}

impl UnionFind {
    pub fn new(n: usize) -> Self {
        Self { parent: (0..n).collect() }
    }
    pub fn find(&mut self, x: usize) -> usize {
        if self.parent[x] != x {
            self.parent[x] = self.find(self.parent[x]);
        }
        self.parent[x]
    }
    pub fn union(&mut self, a: usize, b: usize) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent[ra] = rb;
        }
    }
}

pub fn run_erc_and_solve(input: &ErcInput) -> ErcOutput {
    let mut issues = Vec::new();
    let mut node_voltages = HashMap::new();
    let mut total_current_ma = 0.0_f64;

    // 1. Shorted power/GND rails + nominal DC node voltages
    for net in &input.nets {
        if net.is_power && net.is_ground {
            issues.push(ErcIssueOut {
                id: format!("erc_short_{}", net.name),
                severity: "error".into(),
                code: "SHORTED_RAIL".into(),
                message: format!("Power rail shorted directly to GND on net {}.", net.name),
                part_id: None,
            });
            node_voltages.insert(net.name.clone(), 0.0);
        } else if net.is_power {
            node_voltages.insert(net.name.clone(), 5.0);
        } else if net.is_ground {
            node_voltages.insert(net.name.clone(), 0.0);
        } else {
            node_voltages.insert(net.name.clone(), 3.3);
        }
    }

    // 2. LED without current-limiting resistor
    let has_resistor = input.components.iter().any(|c| c.kind == "resistor");
    for comp in &input.components {
        total_current_ma += comp.current_draw_ma;
        if comp.kind == "led" && !has_resistor {
            issues.push(ErcIssueOut {
                id: format!("erc_led_res_{}", comp.id),
                severity: "warning".into(),
                code: "LED_NO_RESISTOR".into(),
                message: format!("{} ({}) lacks a current-limiting resistor (220Ω–330Ω recommended).", comp.ref_des, comp.name),
                part_id: Some(comp.id.clone()),
            });
        }
        // Floating pin check for active parts
        let connected = comp.pins.iter().filter(|p| p.net_name.is_some()).count();
        if connected > 0 && connected < comp.pins.len() && comp.kind == "led" {
            if let Some(float_pin) = comp.pins.iter().find(|p| p.net_name.is_none()) {
                issues.push(ErcIssueOut {
                    id: format!("erc_float_{}", comp.id),
                    severity: "info".into(),
                    code: "FLOATING_PIN".into(),
                    message: format!("{} has floating pin {}.", comp.ref_des, float_pin.label),
                    part_id: Some(comp.id.clone()),
                });
            }
        }
    }

    ErcOutput {
        issues,
        total_current_ma: (total_current_ma * 10.0).round() / 10.0,
        node_voltages,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flags_shorted_power_rail() {
        let out = run_erc_and_solve(&ErcInput {
            components: vec![],
            nets: vec![ErcNet { name: "SHORT_PWR_GND".into(), is_power: true, is_ground: true }],
        });
        assert_eq!(out.issues.len(), 1);
        assert_eq!(out.issues[0].code, "SHORTED_RAIL");
    }

    #[test]
    fn flags_led_without_resistor() {
        let out = run_erc_and_solve(&ErcInput {
            components: vec![ErcComponent {
                id: "l1".into(),
                ref_des: "D1".into(),
                kind: "led".into(),
                name: "Red LED".into(),
                pins: vec![],
                current_draw_ma: 18.0,
            }],
            nets: vec![],
        });
        assert_eq!(out.issues[0].code, "LED_NO_RESISTOR");
        assert_eq!(out.total_current_ma, 18.0);
    }

    #[test]
    fn union_find_merges_connected_nodes() {
        let mut uf = UnionFind::new(4);
        uf.union(0, 1);
        uf.union(1, 2);
        assert_eq!(uf.find(0), uf.find(2));
        assert_ne!(uf.find(0), uf.find(3));
    }
}
