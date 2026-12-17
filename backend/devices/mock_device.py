"""Deterministic mock; the only adapter wired to the public development server."""
from time import monotonic
from typing import Callable
from uuid import uuid4
from .interface import DeviceInterface, DeviceError
from backend.models.contracts import Configuration, Protocol
from backend.models.thermal import simulate_temperature

class MockDevice(DeviceInterface):
    def __init__(self, clock: Callable[[], float] = monotonic):
        self.clock = clock
        self.connected = False
        self.configuration: Configuration | None = None
        self.protocol: Protocol | None = None
        self.run_id: str | None = None
        self.state = "idle"
        self.fault = False
        self.elapsed_before_start = 0.0
        self.started_at = 0.0

    def connect(self):
        self.connected = True

    def disconnect(self):
        if self.state in ("running", "paused") and self.run_id:
            self.stop(self.run_id)
        self.connected = False

    def get_capabilities(self):
        return {"source": "simulated", "adapter": "python-mock", "hardware_connected": False,
                "device_id": None, "firmware_version": None, "wire_protocol_version": None,
                "platforms": ["EVK · 1 chip", "EVK · 4 chips"],
                "supports_pause": True, "supports_sweep_execution": False,
                "hardware_limits": None, "calibration_id": None}

    def _ensure_idle(self):
        self._elapsed()
        if not self.connected:
            raise DeviceError("Mock disconnected.")
        if self.state in ("running", "paused"):
            raise DeviceError("A mock run is already active.")

    def configure(self, configuration):
        self._ensure_idle()
        if self.fault:
            raise DeviceError("Clear the simulated fault first.")
        self.configuration = configuration
        return configuration

    def get_configuration(self):
        return self.configuration

    def upload_protocol(self, protocol):
        self._ensure_idle()
        self.protocol = protocol
        return protocol

    def start(self):
        self._ensure_idle()
        if self.fault or not self.configuration or not self.protocol:
            raise DeviceError("Mock not ready.")
        self.run_id = uuid4().hex
        self.state = "running"
        self.elapsed_before_start = 0.0
        self.started_at = self.clock()
        return self.run_id

    def _elapsed(self):
        value = self.elapsed_before_start
        if self.state == "running":
            value += max(0.0, self.clock()-self.started_at)
        if self.protocol is not None and value >= self.protocol.total_s and self.state in ("running","paused"):
            value = self.protocol.total_s
            self.elapsed_before_start = value
            self.state = "completed"
        return value

    def _match(self, run_id):
        self._elapsed()
        if run_id != self.run_id:
            raise DeviceError("Run ID does not match the current run.")

    def pause(self, run_id):
        self._match(run_id)
        if self.state != "running":
            raise DeviceError("Only a running mock can pause.")
        self.elapsed_before_start = self._elapsed()
        self.state = "paused"

    def resume(self, run_id):
        self._match(run_id)
        if self.state != "paused":
            raise DeviceError("Only a paused mock can resume.")
        self.started_at = self.clock()
        self.state = "running"

    def stop(self, run_id):
        self._match(run_id)
        if self.state in ("running","paused"):
            self.elapsed_before_start = self._elapsed()
            self.state = "stopped"
        # Stop is idempotent for the same terminal run; never stop a new run.

    def set_fault(self, enabled):
        if enabled and self.run_id and self.state in ("running","paused"):
            self.stop(self.run_id)
        self.fault = enabled

    def get_faults(self):
        return [{"code": "PS-104", "source": "simulated",
                 "description": "Injected demo power supply warning"}] if self.fault else []

    def get_status(self):
        self._elapsed()
        return {"source": "simulated", "connected": self.connected, "hardware_connected": False,
                "run_id": self.run_id, "state": self.state, "faults": self.get_faults()}

    def get_telemetry(self):
        elapsed = self._elapsed()
        p, c = self.protocol, self.configuration
        phase, cycle, within = None, None, None
        active = False
        if p and c and self.run_id and self.state in ("running","paused"):
            cycle = min(p.repetitions, int(elapsed/p.cycle_s)+1)
            position = elapsed % p.cycle_s
            if position < p.baseline_s:
                phase = "baseline"
            elif position < p.baseline_s+p.stimulation_s:
                phase = "stimulation"
                within = (position-p.baseline_s) % (p.sonication_s+p.isi_s)
                active = (self.state == "running" and within < p.sonication_s
                          and c.duty_fraction > 0 and not self.fault)
            else:
                phase = "recovery"
        temp = simulate_temperature(elapsed, c.requested_target_pressure_mpa if c else None)
        return {"source": "simulated", "run_id": self.run_id, "elapsed_s": elapsed,
                "phase": phase, "cycle": cycle, "sonication_elapsed_s": within,
                "acoustic_output_active": active, **temp,
                "measured_voltage_v": None, "measured_current_a": None,
                "measured_target_pressure_mpa": None, "device_timestamp_ms": None}

    def check_ready(self):
        self._ensure_idle()
        if self.fault:
            raise DeviceError("Clear the simulated fault first.")

    def inject_simulated_fault(self, enabled):
        self.set_fault(enabled)
