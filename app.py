"""Serveur principal du Simulateur KCl — Séparation sélective de KCl à partir de saumures multisalines.

Expose l'interface web (Beige & Blanc), les endpoints DWSIM/Thermodynamique/Solubilité/BDD,
le catalogue des opérations unitaires DWSIM avec animations 3D, et le lanceur Ursina + phreeqpython.
"""

from __future__ import annotations

import importlib.util
import json
import mimetypes
import subprocess
import sys
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict
from urllib.parse import urlparse

from database.thermo_db import (
    NOMINAL_INPUTS,
    add_compound,
    add_reaction,
    create_complaint,
    get_complaints,
    get_compounds,
    get_reactions,
    get_scenarios,
    get_unit_operations_catalog,
    init_db,
    save_scenario,
    update_compound,
    update_reaction,
)
from simulation.flowsheet_solver import solve_flowsheet
from simulation.thermo_engine import (
    HAS_PHREEQPYTHON,
    boiling_point_elevation_c,
    compute_solubility_curves,
    water_vapor_pressure_kpa,
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
LATEST_STATE_FILE = BASE_DIR / "database" / "latest_state.json"

HAS_URSINA = importlib.util.find_spec("ursina") is not None


class SimulationStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        init_db()
        self.current_state: Dict[str, Any] = solve_flowsheet(NOMINAL_INPUTS, run_phreeqc=False)

    def get_state(self) -> Dict[str, Any]:
        with self._lock:
            return self.current_state

    def simulate(self, inputs: Dict[str, Any], run_phreeqc: bool = False) -> Dict[str, Any]:
        with self._lock:
            self.current_state = solve_flowsheet(inputs, run_phreeqc=run_phreeqc)
            return self.current_state


STORE = SimulationStore()


class AppHandler(BaseHTTPRequestHandler):
    server_version = "KClSimStudio/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Sortie console propre et concise
        pass

    def _send_json(self, payload: Any, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/state":
            state = STORE.get_state()
            solubility = compute_solubility_curves(
                current_trajectory=state.get("trajectory", []),
                mgcl2_wt_pct_param=state.get("kpis", {}).get("mgcl2_s14_pct", 10.0),
            )
            self._send_json(
                {
                    "state": state,
                    "solubility": solubility,
                    "scenarios": get_scenarios(),
                    "capabilities": {
                        "has_phreeqpython": HAS_PHREEQPYTHON,
                        "has_ursina": HAS_URSINA,
                    },
                }
            )
            return

        if path == "/api/solubility":
            state = STORE.get_state()
            solubility = compute_solubility_curves(
                current_trajectory=state.get("trajectory", []),
                mgcl2_wt_pct_param=state.get("kpis", {}).get("mgcl2_s14_pct", 10.0),
            )
            self._send_json(solubility)
            return

        if path == "/api/database":
            self._send_json(
                {
                    "compounds": get_compounds(),
                    "reactions": get_reactions(),
                    "scenarios": get_scenarios(),
                }
            )
            return

        if path == "/api/unit-ops":
            self._send_json({"unit_ops": get_unit_operations_catalog()})
            return

        if path == "/api/complaints":
            self._send_json({"complaints": get_complaints()})
            return

        # Fichiers statiques avec MIME explicite (indispensable pour ES Modules .js et images)
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        file_path = (STATIC_DIR / rel).resolve()
        if not str(file_path).startswith(str(STATIC_DIR.resolve())) or not file_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Fichier introuvable")
            return

        ext = file_path.suffix.lower()
        explicit_mimes = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".mjs": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }
        content_type = explicit_mimes.get(ext)
        if not content_type:
            mime, _ = mimetypes.guess_type(str(file_path))
            content_type = mime or "application/octet-stream"
        data = file_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json({"error": f"JSON invalide: {exc}"}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/simulate":
            inputs = body.get("inputs", body)
            run_ph = bool(body.get("run_phreeqc", False))
            state = STORE.simulate(inputs, run_phreeqc=run_ph)
            solubility = compute_solubility_curves(
                current_trajectory=state.get("trajectory", []),
                mgcl2_wt_pct_param=state.get("kpis", {}).get("mgcl2_s14_pct", 10.0),
            )
            self._send_json({"state": state, "solubility": solubility})
            return

        if path == "/api/phreeqc-run":
            cur_inputs = body.get("inputs", STORE.get_state().get("inputs", NOMINAL_INPUTS))
            state = STORE.simulate(cur_inputs, run_phreeqc=True)
            self._send_json({"state": state, "phreeqc": state.get("phreeqc", {})})
            return

        if path == "/api/database/compound":
            comp_id = body.get("id", "")
            updates = body.get("updates", {})
            res = update_compound(comp_id, updates)
            self._send_json(res)
            return

        if path == "/api/database/compound/add":
            res = add_compound(body)
            self._send_json(res)
            return

        if path == "/api/database/reaction":
            rxn_id = body.get("id", "")
            updates = body.get("updates", {})
            res = update_reaction(rxn_id, updates)
            self._send_json(res)
            return

        if path == "/api/database/reaction/add":
            res = add_reaction(body)
            self._send_json(res)
            return

        if path == "/api/database/scenario":
            scen_id = body.get("id") or f"custom_{len(get_scenarios()) + 1}"
            name = body.get("name", "Scénario personnalisé")
            desc = body.get("description", "Scénario sauvegardé depuis le simulateur DWSIM")
            inputs = body.get("inputs", STORE.get_state().get("inputs", NOMINAL_INPUTS))
            res = save_scenario(scen_id, name, desc, inputs)
            self._send_json({**res, "scenarios": get_scenarios()})
            return

        if path == "/api/complaints":
            res = create_complaint(body)
            status = HTTPStatus.OK if res.get("saved") else HTTPStatus.BAD_REQUEST
            self._send_json(res, status)
            return

        if path == "/api/dwsim/sensitivity":
            base_inputs = dict(body.get("inputs") or STORE.get_state().get("inputs", NOMINAL_INPUTS))
            param = str(body.get("param", "purge_fraction_pct"))
            min_v = float(body.get("min_val", 4.0))
            max_v = float(body.get("max_val", 20.0))
            steps = max(3, min(30, int(body.get("steps", 11))))
            rows = []
            for i in range(steps):
                val = min_v + (max_v - min_v) * (i / max(1, steps - 1))
                trial = dict(base_inputs)
                trial[param] = val
                st = solve_flowsheet(trial, run_phreeqc=False)
                k = st["kpis"]
                rows.append({
                    "x": round(val, 4),
                    "kcl_s19_kgh": k["kcl_s19_kgh"],
                    "kcl_yield_pct": k["kcl_yield_pct"],
                    "nacl_s7_kgh": k["nacl_s7_kgh"],
                    "mgcl2_s14_pct": k["mgcl2_s14_pct"],
                    "total_evap_kgh": k["total_evap_kgh"],
                    "steam_economy": k["steam_economy"],
                    "specific_energy_kwh_kg": k["specific_energy_kwh_kg"],
                    "boiler_power_mw": st["inputs"]["boiler_power_mw"],
                    "converged": st["converged"],
                })
            self._send_json({"param": param, "rows": rows})
            return

        if path == "/api/dwsim/optimize":
            base_inputs = dict(body.get("inputs") or STORE.get_state().get("inputs", NOMINAL_INPUTS))
            objective = str(body.get("objective", "max_kcl_yield"))
            mg_limit = float(body.get("mg_limit", base_inputs.get("carnallite_limit_mgcl2_pct", 10.0)))
            best_score = None
            best_inputs = dict(base_inputs)
            best_kpis = None
            evals = 0
            # Recherche structurée sur purge (5..16%), puissance chaudière (1.5..2.8 MW), T CR-203 (15..30°C)
            for purge in [5.5, 7.0, 8.5, 9.5, 11.0, 13.0, 15.0]:
                for boiler in [1.65, 1.85, 2.05, 2.25, 2.45]:
                    for t203 in [15.0, 20.0, 25.0]:
                        trial = dict(base_inputs)
                        trial["purge_fraction_pct"] = purge
                        trial["boiler_power_mw"] = boiler
                        trial["cr203_temp_c"] = t203
                        st = solve_flowsheet(trial, run_phreeqc=False)
                        evals += 1
                        k = st["kpis"]
                        if not st["converged"] or k["mgcl2_s14_pct"] > mg_limit:
                            continue
                        if objective == "min_specific_energy":
                            score = -k["specific_energy_kwh_kg"]
                        elif objective == "max_kcl_flow":
                            score = k["kcl_s19_kgh"]
                        else:
                            score = k["kcl_yield_pct"] - 0.05 * k["specific_energy_kwh_kg"]
                        if best_score is None or score > best_score:
                            best_score = score
                            best_inputs = st["inputs"]
                            best_kpis = k
            # Affinage local autour du meilleur point
            if best_kpis is not None:
                p0 = best_inputs["purge_fraction_pct"]
                b0 = best_inputs["boiler_power_mw"]
                for dp in [-0.6, -0.3, 0.0, 0.3, 0.6]:
                    for db in [-0.08, 0.0, 0.08]:
                        trial = dict(best_inputs)
                        trial["purge_fraction_pct"] = max(2.0, min(40.0, p0 + dp))
                        trial["boiler_power_mw"] = max(0.8, min(4.5, b0 + db))
                        st = solve_flowsheet(trial, run_phreeqc=False)
                        evals += 1
                        k = st["kpis"]
                        if not st["converged"] or k["mgcl2_s14_pct"] > mg_limit:
                            continue
                        if objective == "min_specific_energy":
                            score = -k["specific_energy_kwh_kg"]
                        elif objective == "max_kcl_flow":
                            score = k["kcl_s19_kgh"]
                        else:
                            score = k["kcl_yield_pct"] - 0.05 * k["specific_energy_kwh_kg"]
                        if score > best_score:
                            best_score = score
                            best_inputs = st["inputs"]
                            best_kpis = k
            self._send_json({
                "found": best_kpis is not None,
                "evaluations": evals,
                "objective": objective,
                "mg_limit": mg_limit,
                "best_inputs": best_inputs,
                "best_kpis": best_kpis,
            })
            return

        if path == "/api/dwsim/phase-envelope":
            stream_tag = str(body.get("stream", "S2"))
            st = STORE.get_state()["streams"].get(stream_tag) or STORE.get_state()["streams"]["S2"]
            w_na = float(st.get("w_nacl", 0.15))
            w_k = float(st.get("w_kcl", 0.06))
            w_mg = float(st.get("w_mgcl2", 0.02))
            curve = []
            for t in range(20, 145, 5):
                p_pure = water_vapor_pressure_kpa(t)
                bpe = boiling_point_elevation_c(w_na, w_k, w_mg, t)
                p_brine = water_vapor_pressure_kpa(max(0.0, t - bpe))
                curve.append({
                    "temp_c": t,
                    "p_pure_kpa": round(p_pure, 2),
                    "p_brine_kpa": round(p_brine, 2),
                    "bpe_c": round(bpe, 2),
                })
            self._send_json({"stream": stream_tag, "curve": curve})
            return

        if path == "/api/launch-ursina":
            unit_op = body.get("unit_op")
            cur_inputs = body.get("inputs", STORE.get_state().get("inputs", NOMINAL_INPUTS))
            state = STORE.simulate(cur_inputs, run_phreeqc=True)
            LATEST_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
            LATEST_STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

            ursina_installed = importlib.util.find_spec("ursina") is not None
            launched = False
            launch_msg = ""
            if ursina_installed:
                cmd = [sys.executable, str(BASE_DIR / "ursina_3d_process.py"), "--state", str(LATEST_STATE_FILE)]
                if unit_op:
                    cmd.extend(["--unit-op", str(unit_op)])
                try:
                    subprocess.Popen(cmd, cwd=str(BASE_DIR))
                    launched = True
                    launch_msg = "Fenêtre 3D Ursina lancée avec succès avec les données thermodynamiques actuelles !"
                except Exception as exc:
                    launch_msg = f"Échec du lancement Ursina : {exc}"
            else:
                launch_msg = (
                    "Le package `ursina` n'est pas encore installé dans Python. "
                    "La simulation thermodynamique phreeqpython / Pitzer a été exécutée et la vue 3D WebGL intégrée est prête."
                )

            self._send_json(
                {
                    "launched": launched,
                    "has_ursina": ursina_installed,
                    "has_phreeqpython": HAS_PHREEQPYTHON,
                    "message": launch_msg,
                    "install_cmd": "pip install ursina phreeqpython",
                    "state": state,
                }
            )
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Endpoint inconnu")


def main() -> None:
    port = 8055
    server = ThreadingHTTPServer(("127.0.0.1", port), AppHandler)
    url = f"http://127.0.0.1:{port}"
    print("=" * 72)
    print("  Simulateur KCl — Séparation sélective par évaporation & cristallisation")
    print(f"  Serveur démarré sur : {url}")
    print(f"  phreeqpython : {'ACTIF' if HAS_PHREEQPYTHON else 'Mode Pitzer/UNIQUAC calibré (installer phreeqpython pour PHREEQC natif)'}")
    print(f"  ursina 3D    : {'ACTIF' if HAS_URSINA else 'Aperçu 3D WebGL intégré (installer ursina pour fenêtre 3D native)'}")
    print("=" * 72)

    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt du serveur...")
        server.server_close()


if __name__ == "__main__":
    main()
