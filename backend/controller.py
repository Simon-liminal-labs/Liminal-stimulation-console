"""Controller serializes commands and returns provenance-labelled snapshots."""
from datetime import datetime, timezone
from math import isfinite
from threading import RLock
from backend.devices.interface import DeviceInterface, DeviceError
from backend.devices.mock_device import MockDevice
from backend.models.contracts import RunRequest
from backend.models.acoustic import estimate
from backend.models.thermal import demo_rise_c

class Controller:
    def __init__(self, device: DeviceInterface):
        self.device = device
        self.lock = RLock()
        self.requested = None
        self.accepted = None
        self.model_estimated = None
        self.sequence = 0
        self.events = []
        self.device.connect()

    def estimate(self, request: RunRequest):
        result = estimate(request)
        if any(isinstance(v,(float,int)) and not isfinite(v) for v in result.values()):
            raise ValueError("Model produced a non-finite value.")
        return {**result, "demo_temperature_rise_c": demo_rise_c(result["assumed_target_pressure_mpa"])}

    def _event(self, action):
        self.events.append({"at": datetime.now(timezone.utc).isoformat(), "action": action,
                            "run_id": self.device.get_status()["run_id"]})
        self.events = self.events[-2000:]

    def snapshot(self):
        with self.lock:
            self.sequence += 1
            telemetry = self.device.get_telemetry()
            status = self.device.get_status()
            return {"schema_version": 1, "sequence": self.sequence,
                    "host_timestamp": datetime.now(timezone.utc).isoformat(),
                    "capabilities": self.device.get_capabilities(), "status": status,
                    "requested": self.requested, "accepted": self.accepted,
                    "model_estimated": self.model_estimated,
                    "simulated_telemetry": telemetry if telemetry.get("source")=="simulated" else None,
                    "device_reported": None if telemetry.get("source")=="simulated" else telemetry,
                    "events": list(self.events)}

    def start(self, request: RunRequest):
        with self.lock:
            if self.device.get_status()["state"] in ("running","paused"):
                raise DeviceError("A run is already active.")
            # This server intentionally has no calibrated hardware control.
            if not isinstance(self.device, MockDevice):
                raise DeviceError("Real hardware integration is not enabled.")
            if request.configuration.duty_fraction <= 0:
                raise DeviceError("Set a positive duty cycle.")
            if request.configuration.control_mode=="pressure" and not request.configuration.requested_target_pressure_mpa:
                raise DeviceError("Set a positive target pressure.")
            if request.configuration.control_mode=="voltage" and not request.configuration.requested_drive_voltage_v:
                raise DeviceError("Set a positive drive voltage.")
            model = self.estimate(request)
            accepted_config = self.device.configure(request.configuration)
            accepted_protocol = self.device.upload_protocol(request.protocol)
            accepted_request = RunRequest(mode=request.mode, configuration=accepted_config, protocol=accepted_protocol)
            self.device.start()
            self.requested = request.model_dump(mode="json")
            self.accepted = accepted_request.model_dump(mode="json")
            self.model_estimated = self.estimate(accepted_request) if accepted_request != request else model
            self._event("start")
            return self.snapshot()

    def command(self, run_id: str, action: str):
        with self.lock:
            if action not in ("pause","resume","stop"):
                raise DeviceError("Unknown command.")
            getattr(self.device, action)(run_id)
            self._event(action)
            return self.snapshot()

    def inject_fault(self, enabled: bool):
        with self.lock:
            if not isinstance(self.device, MockDevice):
                raise DeviceError("Fault injection is mock-only.")
            self.device.set_fault(enabled)
            self._event("inject simulated fault" if enabled else "clear simulated fault")
            return self.snapshot()
