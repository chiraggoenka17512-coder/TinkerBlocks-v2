pub mod cad_collision;
pub mod circuit_solver;
pub mod drc;
pub mod exporters;
pub mod pcb_router;

use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn auto_route_pcb_json(input_json: &str) -> String {
    let input: pcb_router::AutoRouteInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    let out = pcb_router::auto_route_pcb(&input);
    serde_json::to_string(&out).unwrap_or_else(|_| "{}".into())
}

#[wasm_bindgen]
pub fn run_drc_json(input_json: &str) -> String {
    let input: drc::DrcInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    let out = drc::run_drc(&input);
    serde_json::to_string(&out).unwrap_or_else(|_| "{}".into())
}

#[wasm_bindgen]
pub fn run_erc_json(input_json: &str) -> String {
    let input: circuit_solver::ErcInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    let out = circuit_solver::run_erc_and_solve(&input);
    serde_json::to_string(&out).unwrap_or_else(|_| "{}".into())
}

#[wasm_bindgen]
pub fn check_cad_collision_json(input_json: &str) -> String {
    let input: cad_collision::CadCollisionInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    let out = cad_collision::check_cad_collision(&input);
    serde_json::to_string(&out).unwrap_or_else(|_| "{}".into())
}

#[wasm_bindgen]
pub fn generate_gerber_bundle_json(input_json: &str) -> String {
    let input: exporters::GerberBundleInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    let out = exporters::generate_gerber_bundle(&input);
    serde_json::to_string(&out).unwrap_or_else(|_| "{}".into())
}

#[wasm_bindgen]
pub fn generate_easyeda_json(input_json: &str) -> String {
    let input: exporters::GerberBundleInput = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return format!("{{\"error\":\"{}\"}}", e),
    };
    exporters::generate_easyeda_json(&input)
}
