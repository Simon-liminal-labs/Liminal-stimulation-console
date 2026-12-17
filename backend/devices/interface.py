"""Host-side contract for the future Nordic adapter.

This is not a BLE/USB packet specification. All hardware-facing operations
must return acknowledged readback or raise; no silent success. Timing and
safety must be enforced by firmware independently of this Python process.
"""
from abc import ABC, abstractmethod
from backend.models.contracts import Configuration, Protocol

class DeviceError(RuntimeError):
    pass

class DeviceInterface(ABC):
    @abstractmethod
    def connect(self) -> None: ...
    @abstractmethod
    def disconnect(self) -> None: ...
    @abstractmethod
    def get_capabilities(self) -> dict: ...
    @abstractmethod
    def get_status(self) -> dict: ...
    @abstractmethod
    def configure(self, configuration: Configuration) -> Configuration: ...
    @abstractmethod
    def get_configuration(self) -> Configuration | None: ...
    @abstractmethod
    def upload_protocol(self, protocol: Protocol) -> Protocol: ...
    @abstractmethod
    def start(self) -> str: ...
    @abstractmethod
    def pause(self, run_id: str) -> None: ...
    @abstractmethod
    def resume(self, run_id: str) -> None: ...
    @abstractmethod
    def stop(self, run_id: str) -> None: ...
    @abstractmethod
    def get_telemetry(self) -> dict: ...
    @abstractmethod
    def get_faults(self) -> list[dict]: ...

    def check_ready(self) -> None:
        """Verify connection, firmware readiness and interlocks; fail closed by default."""
        raise DeviceError("Adapter readiness check not implemented.")

    def inject_simulated_fault(self, enabled: bool) -> None:
        raise DeviceError("Fault injection is mock-only.")
