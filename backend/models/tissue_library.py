"""Unvalidated homogeneous demo presets, not anatomical path models."""
from .contracts import Tissue
def get_preset(name: str) -> Tissue:
    presets = {
        "Generic soft tissue": (1540,1050,.58,.3,3600,.5),
        "Skin to vagus nerve": (1540,1050,.58,.3,3600,.5),
        "Brain": (1560,1040,.45,.25,3600,.5),
        "Skin to spleen": (1567,1054,.4,.25,3600,.5),
        "Water": (1480,998,.0022,.0022,4180,.6),
    }
    speed,density,att,absorption,capacity,conductivity = presets[name]
    return Tissue(name=name, sound_speed_m_s=speed, density_kg_m3=density,
                  attenuation_db_cm_mhz=att, absorption_db_cm_mhz=absorption,
                  heat_capacity_j_kg_k=capacity, conductivity_w_m_k=conductivity,
                  water_sound_speed_m_s=1480, water_density_kg_m3=998,
                  water_attenuation_db_cm_mhz=.0022)
