"""Mock-only unit and API tests. No hardware ports are used."""
from copy import deepcopy
from math import isclose
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from backend.app import create_app
from backend.controller import Controller
from backend.devices.interface import DeviceError
from backend.devices.mock_device import MockDevice
from backend.models.acoustic import estimate, pulse_window, exposure_window
from backend.models.calibration import Uncalibrated, CalibrationUnavailable
from backend.models.contracts import RunRequest
from backend.models.tissue_library import get_preset

class Clock:
    def __init__(self): self.t = 0.0
    def __call__(self): return self.t
    def advance(self, s): self.t += s

def payload(mode="basic", tissue="Generic soft tissue", depth=10):
    cfg = {
        "platform":"EVK · 1 chip", "control_mode":"pressure",
        "requested_target_pressure_mpa":1.0, "requested_drive_voltage_v":None,
        "frequency_mhz":4.0, "prf_hz":1000.0, "duty_fraction":.2,
        "device_temperature_limit_c":39.0, "target_temperature_rise_limit_c":1.0,
        "aperture_mm":5.0, "focus":{"kind":"single","point_mm":[0,0,depth]},
        "tissue":get_preset(tissue).model_dump(mode="json"),
    }
    protocol = {"sonication_s":3.0,"isi_s":0.0,"baseline_s":0.0,
                "stimulation_s":3.0,"recovery_s":0.0,"repetitions":1}
    if mode!="basic": protocol.update(isi_s=4.5,baseline_s=1,stimulation_s=15,recovery_s=1,repetitions=2)
    return {"mode":mode,"configuration":cfg,"protocol":protocol}

def test_models_and_provenance():
    request=RunRequest.model_validate(payload())
    e=estimate(request)
    assert e["assumed_target_pressure_mpa"]==1
    assert isclose(e["required_water_equivalent_pressure_mpa"],10**((.58-.0022)*4/20))
    assert e["pulse_duration_us"]==200
    assert e["total_pulses"]==3000
    assert isclose(e["total_on_time_s"],.6)
    assert e["hardware_achievability"]=="unknown"
    assert e["required_drive_voltage_v"] is None
    water=estimate(RunRequest.model_validate(payload(tissue="Water")))
    assert water["required_water_equivalent_pressure_mpa"]==1
    assert pulse_window(.0001,1000,.2)==(1,.0001)
    assert exposure_window(7.5,3,4.5,1000,.2)==(3000,.6,1)
    with pytest.raises(CalibrationUnavailable):
        Uncalibrated().required_drive_voltage_v(request.configuration)

def test_voltage_mode_has_no_invented_pressure():
    p=payload("advanced")
    p["configuration"].update(control_mode="voltage",requested_target_pressure_mpa=None,requested_drive_voltage_v=70)
    e=estimate(RunRequest.model_validate(p))
    assert e["assumed_target_pressure_mpa"] is None
    assert e["required_water_equivalent_pressure_mpa"] is None
    assert e["mi_estimate"] is None

def test_invalid_configurations():
    with pytest.raises(ValidationError): RunRequest.model_validate(payload(depth=16))
    p=payload(depth=16);p["configuration"]["platform"]="EVK · 4 chips"
    assert RunRequest.model_validate(p).configuration.focus.point_mm[2]==16
    p=payload();p["configuration"]["duty_fraction"]=1.01
    with pytest.raises(ValidationError): RunRequest.model_validate(p)
    p=payload();p["configuration"]["prf_hz"]=float("nan")
    with pytest.raises(ValidationError): RunRequest.model_validate(p)
    p=payload();p["protocol"]["stimulation_s"]=2
    with pytest.raises(ValidationError): RunRequest.model_validate(p)

def test_mock_protocol_clock_and_run_id():
    clock=Clock();controller=Controller(MockDevice(clock))
    s=controller.start(RunRequest.model_validate(payload("standard")))
    run_id=s["status"]["run_id"]
    assert s["status"]["state"]=="running"
    assert s["simulated_telemetry"]["phase"]=="baseline"
    assert s["device_reported"] is None
    assert s["requested"]==s["accepted"]
    assert s["model_estimated"]["source"]=="illustrative_model"
    with pytest.raises(DeviceError): controller.start(RunRequest.model_validate(payload()))
    clock.advance(1.5)
    assert controller.snapshot()["simulated_telemetry"]["acoustic_output_active"]
    controller.command(run_id,"pause");clock.advance(10)
    assert controller.snapshot()["simulated_telemetry"]["elapsed_s"]==1.5
    assert not controller.snapshot()["simulated_telemetry"]["acoustic_output_active"]
    controller.command(run_id,"resume");clock.advance(4)
    assert not controller.snapshot()["simulated_telemetry"]["acoustic_output_active"]
    with pytest.raises(DeviceError): controller.command("wrong","stop")
    controller.command(run_id,"stop");controller.command(run_id,"stop")
    assert controller.snapshot()["status"]["state"]=="stopped"
    newer=controller.start(RunRequest.model_validate(payload()))
    assert newer["status"]["run_id"]!=run_id
    with pytest.raises(DeviceError): controller.command(run_id,"stop")
    clock.advance(4)
    assert controller.snapshot()["status"]["state"]=="completed"
    assert controller.snapshot()["simulated_telemetry"]["elapsed_s"]==3

def test_fault_injection():
    controller=Controller(MockDevice(Clock()))
    controller.start(RunRequest.model_validate(payload()))
    s=controller.inject_fault(True)
    assert s["status"]["state"]=="stopped"
    assert s["status"]["faults"][0]["code"]=="PS-104"
    with pytest.raises(DeviceError):controller.start(RunRequest.model_validate(payload()))
    controller.inject_fault(False)
    assert controller.start(RunRequest.model_validate(payload()))["status"]["state"]=="running"

def test_api_and_loopback_contract():
    c=TestClient(create_app(Controller(MockDevice(Clock()))))
    headers={"X-Liminal-Local":"1"}
    assert c.get("/api/v1/info").json()["hardware_connected"] is False
    assert c.post("/api/v1/runs",json=payload()).status_code==403
    assert c.post("/api/v1/runs",json=payload(),headers={**headers,"Origin":"https://example.com"}).status_code==403
    assert c.post("/api/v1/runs",json=payload(depth=16),headers=headers).status_code==422
    s=c.post("/api/v1/runs",json=payload(),headers=headers)
    assert s.status_code==200,s.text
    s=s.json();run_id=s["status"]["run_id"]
    assert s["device_reported"] is None
    assert c.post("/api/v1/runs/"+run_id+"/command",json={"action":"pause"},headers=headers).json()["status"]["state"]=="paused"
    assert c.post("/api/v1/runs/"+run_id+"/command",json={"action":"resume"},headers=headers).json()["status"]["state"]=="running"
    assert c.post("/api/v1/runs/"+run_id+"/command",json={"action":"stop"},headers=headers).json()["status"]["state"]=="stopped"
    assert c.get("/?backend=local").status_code==200
    assert c.get("/frontend/console.js").status_code==200
    assert c.get("/backend/devices/mock_device.py").status_code==404
