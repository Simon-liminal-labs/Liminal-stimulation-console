"""Extension point for private, versioned measured calibration datasets."""
from typing import Protocol
from .contracts import Configuration

class CalibrationUnavailable(RuntimeError):
    pass

class CalibrationModel(Protocol):
    def required_drive_voltage_v(self, configuration: Configuration) -> float: ...
    def estimated_target_pressure_mpa(self, configuration: Configuration, voltage_v: float) -> float: ...

class Uncalibrated:
    """Fail closed: no invented voltage/pressure transfer function."""
    def required_drive_voltage_v(self, configuration: Configuration) -> float:
        raise CalibrationUnavailable("No measured calibration is installed.")
    def estimated_target_pressure_mpa(self, configuration: Configuration, voltage_v: float) -> float:
        raise CalibrationUnavailable("No measured calibration is installed.")
