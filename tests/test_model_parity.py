"""Cross-language parity for the public model fallback, if Node.js is installed."""
import json
from pathlib import Path
import shutil
import subprocess
import pytest
from backend.models.acoustic import estimate
from backend.models.contracts import RunRequest
from test_mock import payload

ROOT = Path(__file__).resolve().parents[1]
@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js is optional for browser-model parity")
@pytest.mark.parametrize("name,depth", [("Generic soft tissue",10),("Water",15),("Brain",12)])
def test_browser_model_parity(name,depth):
    request = payload(tissue=name,depth=depth)
    python = estimate(RunRequest.model_validate(request))
    script = """
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({});
vm.runInContext("const BASIC_TISSUE='Generic soft tissue';"+fs.readFileSync('frontend/models.js','utf8'),ctx);
const request=JSON.parse(fs.readFileSync(0,'utf8')),c=request.configuration,t=c.tissue,p=request.protocol;
ctx.d={pressure:c.requested_target_pressure_mpa,pressureUnit:'MPa',frequency:c.frequency_mhz,
prf:c.prf_hz/1000,duty:c.duty_fraction*100,sd:p.sonication_s,isi:p.isi_s,baseline:p.baseline_s/60,
stim:p.stimulation_s/60,post:p.recovery_s/60,reps:p.repetitions,targetDensity:t.density_kg_m3,
targetSpeed:t.sound_speed_m_s,targetAtt:t.attenuation_db_cm_mhz,waterSpeed:t.water_sound_speed_m_s,
waterDensity:t.water_density_kg_m3,waterAtt:t.water_attenuation_db_cm_mhz,absorption:t.absorption_db_cm_mhz,
heatCapacity:t.heat_capacity_j_kg_k,conductivity:t.conductivity_w_m_k,pathMM:12,apertureMM:c.aperture_mm,
focus:0,foci:[c.focus.point_mm]};
console.log(JSON.stringify(vm.runInContext('acousticCalculation(d)',ctx)));
"""
    browser=json.loads(subprocess.check_output(["node","-e",script],input=json.dumps(request),text=True,cwd=ROOT))
    for js,py in [("loss","attenuation_db"),("intensity","isppa_w_cm2"),
                  ("ispta","ispta_w_cm2"),("pulseUs","pulse_duration_us"),
                  ("totalPulses","total_pulses"),("totalOn","total_on_time_s"),
                  ("lambda","wavelength_mm"),("lateral","lateral_fwhm_mm_ideal")]:
        assert browser[js]==pytest.approx(python[py])
    assert browser["p"]/1000==pytest.approx(python["required_water_equivalent_pressure_mpa"])
