use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct FootprintHeightInput {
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
    #[serde(rename = "heightMm")]
    pub height_mm: f64,
}

#[derive(Debug, Deserialize)]
pub struct CadCollisionInput {
    #[serde(rename = "boardWidthMm")]
    pub board_width_mm: f64,
    #[serde(rename = "boardHeightMm")]
    pub board_height_mm: f64,
    #[serde(rename = "baseHeightMm")]
    pub base_height_mm: f64,
    #[serde(rename = "lidHeightMm")]
    pub lid_height_mm: f64,
    #[serde(rename = "standoffHeightMm")]
    pub standoff_height_mm: f64,
    #[serde(rename = "wallThicknessMm")]
    pub wall_thickness_mm: f64,
    #[serde(default)]
    pub footprints: Vec<FootprintHeightInput>,
}

#[derive(Debug, Serialize)]
pub struct CollisionPair {
    #[serde(rename = "partIdA")]
    pub part_id_a: String,
    #[serde(rename = "partIdB")]
    pub part_id_b: String,
    pub label: String,
    #[serde(rename = "overlapMm")]
    pub overlap_mm: f64,
}

#[derive(Debug, Serialize)]
pub struct CadCollisionOutput {
    pub collisions: Vec<CollisionPair>,
}

/// Fast 3D AABB interference checks between PCB component heights and enclosure walls/lid.
pub fn check_cad_collision(input: &CadCollisionInput) -> CadCollisionOutput {
    let mut collisions = Vec::new();
    let max_inner_h = input.base_height_mm + input.lid_height_mm - input.standoff_height_mm - 1.6 - input.wall_thickness_mm;

    for fp in &input.footprints {
        if fp.height_mm > max_inner_h {
            collisions.push(CollisionPair {
                part_id_a: fp.part_id.clone(),
                part_id_b: "enclosure_lid".into(),
                label: format!("{} collides with top lid", fp.ref_des),
                overlap_mm: ((fp.height_mm - max_inner_h) * 100.0).round() / 100.0,
            });
        }
        if fp.x_mm - fp.width_mm / 2.0 < 0.0
            || fp.x_mm + fp.width_mm / 2.0 > input.board_width_mm
            || fp.y_mm - fp.depth_mm / 2.0 < 0.0
            || fp.y_mm + fp.depth_mm / 2.0 > input.board_height_mm
        {
            collisions.push(CollisionPair {
                part_id_a: fp.part_id.clone(),
                part_id_b: "enclosure_wall".into(),
                label: format!("{} overlaps outer wall", fp.ref_des),
                overlap_mm: 1.0,
            });
        }
    }

    // Component-to-component 2D/3D AABB overlap check
    for i in 0..input.footprints.len() {
        for j in (i + 1)..input.footprints.len() {
            let a = &input.footprints[i];
            let b = &input.footprints[j];
            let ox = (a.width_mm + b.width_mm) / 2.0 - (a.x_mm - b.x_mm).abs();
            let oy = (a.depth_mm + b.depth_mm) / 2.0 - (a.y_mm - b.y_mm).abs();
            if ox > 0.1 && oy > 0.1 {
                collisions.push(CollisionPair {
                    part_id_a: a.part_id.clone(),
                    part_id_b: b.part_id.clone(),
                    label: format!("{} overlaps {}", a.ref_des, b.ref_des),
                    overlap_mm: (ox.min(oy) * 100.0).round() / 100.0,
                });
            }
        }
    }

    CadCollisionOutput { collisions }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_collision_when_parts_fit() {
        let out = check_cad_collision(&CadCollisionInput {
            board_width_mm: 100.0,
            board_height_mm: 72.0,
            base_height_mm: 14.0,
            lid_height_mm: 12.0,
            standoff_height_mm: 4.0,
            wall_thickness_mm: 2.0,
            footprints: vec![FootprintHeightInput {
                part_id: "p1".into(),
                ref_des: "U1".into(),
                x_mm: 50.0,
                y_mm: 36.0,
                width_mm: 20.0,
                depth_mm: 20.0,
                height_mm: 10.0,
            }],
        });
        assert!(out.collisions.is_empty());
    }

    #[test]
    fn detects_lid_height_collision() {
        let out = check_cad_collision(&CadCollisionInput {
            board_width_mm: 100.0,
            board_height_mm: 72.0,
            base_height_mm: 10.0,
            lid_height_mm: 6.0,
            standoff_height_mm: 4.0,
            wall_thickness_mm: 2.0,
            footprints: vec![FootprintHeightInput {
                part_id: "p1".into(),
                ref_des: "C1".into(),
                x_mm: 50.0,
                y_mm: 36.0,
                width_mm: 10.0,
                depth_mm: 10.0,
                height_mm: 16.0,
            }],
        });
        assert!(!out.collisions.is_empty());
        assert_eq!(out.collisions[0].part_id_b, "enclosure_lid");
    }
}
