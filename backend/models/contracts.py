"""Versioned host-side domain contract; this is NOT an MCU wire protocol."""
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator

NonNegative = Annotated[FiniteFloat, Field(ge=0)]
Positive = Annotated[FiniteFloat, Field(gt=0)]
Fraction = Annotated[FiniteFloat, Field(ge=0, le=1)]
Point = tuple[FiniteFloat, FiniteFloat, FiniteFloat]

class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

class Tissue(Contract):
    name: str
    customized: bool = False
    sound_speed_m_s: Positive
    density_kg_m3: Positive
    attenuation_db_cm_mhz: NonNegative
    absorption_db_cm_mhz: NonNegative
    heat_capacity_j_kg_k: Positive
    conductivity_w_m_k: NonNegative
    water_sound_speed_m_s: Positive
    water_density_kg_m3: Positive
    water_attenuation_db_cm_mhz: NonNegative

    @model_validator(mode="after")
    def check_absorption(self):
        if self.absorption_db_cm_mhz > self.attenuation_db_cm_mhz:
            raise ValueError("Absorption cannot exceed total attenuation.")
        return self

class Focus(Contract):
    kind: Literal["single", "sweep"]
    point_mm: Point
    # Each axis is (start, step, stop). Beamforming and sweep execution
    # are not implemented; these coordinates are passed through to the mock.
    sweep_axes_mm: tuple[Point, Point, Point] | None = None

    @model_validator(mode="after")
    def check_focus(self):
        if self.point_mm[2] <= 0:
            raise ValueError("Target depth must be positive.")
        if self.kind == "sweep":
            if self.sweep_axes_mm is None:
                raise ValueError("Sweep axes are required.")
            for start, step, stop in self.sweep_axes_mm:
                if step <= 0 or stop < start:
                    raise ValueError("Sweep step must be positive and stop >= start.")
            if self.sweep_axes_mm[2][0] <= 0:
                raise ValueError("Sweep depths must be positive.")
        return self

class Configuration(Contract):
    platform: Literal["EVK · 1 chip", "EVK · 4 chips"]
    control_mode: Literal["pressure", "voltage"]
    requested_target_pressure_mpa: NonNegative | None
    requested_drive_voltage_v: NonNegative | None
    frequency_mhz: Positive
    prf_hz: Positive
    duty_fraction: Fraction
    device_temperature_limit_c: FiniteFloat
    target_temperature_rise_limit_c: NonNegative
    aperture_mm: Positive
    focus: Focus
    tissue: Tissue

    @model_validator(mode="after")
    def check_control(self):
        if self.control_mode == "pressure":
            if self.requested_target_pressure_mpa is None or self.requested_drive_voltage_v is not None:
                raise ValueError("Pressure control requires a target pressure and no voltage command.")
        elif self.requested_drive_voltage_v is None or self.requested_target_pressure_mpa is not None:
            raise ValueError("Voltage control requires a voltage and no pressure command.")
        depth = self.focus.point_mm[2]
        if self.focus.sweep_axes_mm:
            depth = max(depth, self.focus.sweep_axes_mm[2][2])
        if self.platform == "EVK · 1 chip" and depth > 15:
            raise ValueError("Select the four-chip EVK for target depths greater than 15 mm.")
        return self

class Protocol(Contract):
    sonication_s: Positive
    isi_s: NonNegative
    baseline_s: NonNegative
    stimulation_s: Positive
    recovery_s: NonNegative
    repetitions: Annotated[int, Field(ge=1, strict=True)]

    @model_validator(mode="after")
    def check_duration(self):
        from math import isfinite
        if not isfinite(self.total_s):
            raise ValueError("Protocol duration must be finite.")
        return self

    @property
    def cycle_s(self) -> float:
        return self.baseline_s + self.stimulation_s + self.recovery_s

    @property
    def total_s(self) -> float:
        return self.cycle_s * self.repetitions

class RunRequest(Contract):
    mode: Literal["basic", "standard", "advanced"]
    configuration: Configuration
    protocol: Protocol

    @model_validator(mode="after")
    def check_basic(self):
        p, c = self.protocol, self.configuration
        if self.mode == "basic" and (c.control_mode != "pressure" or c.focus.kind != "single"
                or p.baseline_s != 0 or p.recovery_s != 0 or p.isi_s != 0
                or p.repetitions != 1 or p.stimulation_s != p.sonication_s):
            raise ValueError("Basic mode supports one stationary sonication.")
        return self

class Command(Contract):
    action: Literal["pause", "resume", "stop"]

class FaultRequest(Contract):
    enabled: bool
