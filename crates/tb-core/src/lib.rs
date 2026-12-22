use std::collections::HashMap;

/// Disjoint-set (Union-Find) netlist kernel migrated from breadboardNetSolver.ts.
/// Zero DOM/Three.js coupling; ready for wasm-bindgen exposure.
#[derive(Debug, Default)]
pub struct UnionFind {
    parent: HashMap<String, String>,
    rank: HashMap<String, u32>,
}

impl UnionFind {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn ensure(&mut self, node: &str) {
        if !self.parent.contains_key(node) {
            self.parent.insert(node.to_string(), node.to_string());
            self.rank.insert(node.to_string(), 0);
        }
    }

    pub fn find(&mut self, node: &str) -> String {
        self.ensure(node);
        let p = self.parent.get(node).cloned().unwrap_or_else(|| node.to_string());
        if p != node {
            let root = self.find(&p);
            self.parent.insert(node.to_string(), root.clone());
            return root;
        }
        p
    }

    pub fn union(&mut self, a: &str, b: &str) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra == rb {
            return;
        }
        let rank_a = *self.rank.get(&ra).unwrap_or(&0);
        let rank_b = *self.rank.get(&rb).unwrap_or(&0);
        if rank_a < rank_b {
            self.parent.insert(ra, rb);
        } else if rank_a > rank_b {
            self.parent.insert(rb, ra);
        } else {
            self.parent.insert(rb, ra.clone());
            self.rank.insert(ra, rank_a + 1);
        }
    }

    pub fn connected(&mut self, a: &str, b: &str) -> bool {
        self.find(a) == self.find(b)
    }

    pub fn nets(&mut self) -> Vec<Vec<String>> {
        let keys: Vec<String> = self.parent.keys().cloned().collect();
        let mut groups: HashMap<String, Vec<String>> = HashMap::new();
        for k in keys {
            let root = self.find(&k);
            groups.entry(root).or_default().push(k);
        }
        groups.into_values().collect()
    }
}

/// Grid snapping helper (2.54 mm breadboard pitch, configurable).
pub fn snap_mm(value: f64, pitch_mm: f64) -> f64 {
    if pitch_mm <= 0.0 {
        return value;
    }
    (value / pitch_mm).round() * pitch_mm
}

/// Manhattan distance cost helper for 2D/3D wire routing.
pub fn manhattan_cost(x1: f64, y1: f64, z1: f64, x2: f64, y2: f64, z2: f64) -> f64 {
    (x2 - x1).abs() + (y2 - y1).abs() + (z2 - z1).abs()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn union_find_merges_breadboard_nets() {
        let mut uf = UnionFind::new();
        uf.union("uno:D13", "bb:A10");
        uf.union("bb:A10", "bb:B10");
        uf.union("bb:B10", "led1:anode");
        assert!(uf.connected("uno:D13", "led1:anode"));
        assert!(!uf.connected("uno:D13", "uno:GND"));
    }

    #[test]
    fn snap_and_manhattan_work() {
        assert!((snap_mm(5.1, 2.54) - 5.08).abs() < 1e-6);
        assert!((manhattan_cost(0.0, 0.0, 0.0, 3.0, 4.0, 5.0) - 12.0).abs() < 1e-6);
    }
}

/// Differential-drive non-slipping wheel displacement & odometry kernel.
/// Migrated from roboticsArenaPhysics.ts for deterministic Rust/WASM execution.
#[derive(Debug, Clone, Copy)]
pub struct DiffDriveStep {
    pub linear_vel: f64,
    pub yaw_rate: f64,
    pub left_wheel_delta_rad: f64,
    pub right_wheel_delta_rad: f64,
}

pub fn move_towards(current: f64, target: f64, max_delta: f64) -> f64 {
    if (target - current).abs() <= max_delta {
        target
    } else {
        current + (target - current).signum() * max_delta
    }
}

pub fn compute_diff_drive_odometry(
    actual_fwd_dist: f64,
    delta_yaw_rad: f64,
    half_track: f64,
    wheel_radius: f64,
) -> (f64, f64) {
    let ds_left = actual_fwd_dist - delta_yaw_rad * half_track;
    let ds_right = actual_fwd_dist + delta_yaw_rad * half_track;
    (-ds_left / wheel_radius, -ds_right / wheel_radius)
}

#[cfg(test)]
mod drive_tests {
    use super::*;

    #[test]
    fn move_towards_clamps_smoothly() {
        assert!((move_towards(0.0, 10.0, 2.5) - 2.5).abs() < 1e-6);
        assert!((move_towards(9.0, 10.0, 2.5) - 10.0).abs() < 1e-6);
    }

    #[test]
    fn odometry_straight_and_turn_match() {
        let (dl, dr) = compute_diff_drive_odometry(1.0, 0.0, 1.5, 0.5);
        assert!((dl - dr).abs() < 1e-6);
        assert!((dl + 2.0).abs() < 1e-6);

        // Positive CCW yaw (turning left): right wheel travels further forward
        let (tl, tr) = compute_diff_drive_odometry(0.0, 0.1, 1.5, 0.5);
        assert!(tr < tl); // more negative spin = more forward roll
    }
}
