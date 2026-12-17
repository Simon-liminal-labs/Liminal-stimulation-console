'use strict';
// Browser-to-host contract. Never opens a hardware port.
class LocalMockAdapter {
  constructor() { this.base='/api/v1'; }
  async request(path, body) {
    const signal=AbortSignal.timeout(4000);
    const options={signal,cache:'no-store',credentials:'same-origin'};
    if(body!==undefined){options.method='POST';options.headers={'Content-Type':'application/json','X-Liminal-Local':'1'};options.body=JSON.stringify(body);}
    const res=await fetch(this.base+path,options);
    const json=await res.json();
    if(!res.ok){const detail=Array.isArray(json.detail)?json.detail.map(e=>e.loc?.slice(1).join('.')+': '+e.msg).join('; '):json.detail;throw new Error(detail||'Local API error '+res.status);}
    return json;
  }
  async connect(){const info=await this.request('/info');if(info.schema_version!==1||info.backend!=='python-mock'||info.hardware_connected!==false)throw new Error('Unsupported or non-mock backend.');return info;}
  snapshot(){return this.request('/snapshot');}
  estimate(request){return this.request('/estimate',request);}
  start(request){return this.request('/runs',request);}
  command(id,action){return this.request('/runs/'+encodeURIComponent(id)+'/command',{action});}
  setFault(enabled){return this.request('/mock/fault',{enabled});}
}
function selectLocalAdapter(){
  const local=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
  return local&&location.protocol==='http:'&&new URLSearchParams(location.search).get('backend')==='local'?new LocalMockAdapter():null;
}
function makeRunRequest(d,uiMode){
  const pressureMode=uiMode!=='advanced'||d.control!=='Voltage';
  const position=d.focus===3?d.sweep.map(axis=>axis[0]):d.foci[d.focus];
  return {mode:uiMode,configuration:{
    platform:d.motherboard,control_mode:pressureMode?'pressure':'voltage',
    requested_target_pressure_mpa:pressureMode?(d.pressureUnit==='MPa'?d.pressure:d.pressure/1000):null,
    requested_drive_voltage_v:pressureMode?null:d.voltage,
    frequency_mhz:d.frequency,prf_hz:d.prf*1000,duty_fraction:d.duty/100,
    device_temperature_limit_c:d.deviceUnit==='°F'?(d.device-32)/1.8:d.device,
    target_temperature_rise_limit_c:d.targetUnit.startsWith('°F')?d.target/1.8:d.target,
    aperture_mm:d.apertureMM,focus:{kind:d.focus===3?'sweep':'single',point_mm:position,sweep_axes_mm:d.focus===3?d.sweep:null},
    tissue:{name:d.tissue,customized:!!d.tissueCustomized,sound_speed_m_s:d.targetSpeed,density_kg_m3:d.targetDensity,
      attenuation_db_cm_mhz:d.targetAtt,absorption_db_cm_mhz:d.absorption,heat_capacity_j_kg_k:d.heatCapacity,
      conductivity_w_m_k:d.conductivity,water_sound_speed_m_s:d.waterSpeed,water_density_kg_m3:d.waterDensity,
      water_attenuation_db_cm_mhz:d.waterAtt}
  },protocol:{sonication_s:d.sd,isi_s:d.isi,baseline_s:d.baseline*60,stimulation_s:uiMode==='basic'?d.sd:d.stim*60,recovery_s:d.post*60,repetitions:Math.max(1,Math.floor(d.reps))}};
}
// Map named SI-unit fields to the existing drawing functions. All values
// are model estimates, not actual device measurements.
function legacyEstimate(e){
  const kpa=x=>x===null?null:x*1000;
  return {p:kpa(e.required_water_equivalent_pressure_mpa),pt:kpa(e.assumed_target_pressure_mpa),
    loss:e.attenuation_db,pressureReference:'target',estimatedPathMM:e.estimated_path_mm,
    intensity:e.isppa_w_cm2,iwater:e.water_isppa_w_cm2,ispta:e.ispta_w_cm2,isptaCycle:e.ispta_cycle_w_cm2,
    mi:e.mi_estimate,pulseUs:e.pulse_duration_us,pulses:e.pulses_per_sonication,on:e.on_time_per_sonication_s,
    exposureOn:e.on_time_per_stimulation_phase_s,totalOn:e.total_on_time_s,totalPulses:e.total_pulses,
    totalTrains:e.total_sonications,totalDuration:e.protocol_duration_s/60,lambda:e.wavelength_mm,
    zw:e.water_impedance_mrayl,zt:e.target_impedance_mrayl,fn:e.f_number,lateral:e.lateral_fwhm_mm_ideal,
    axial:e.axial_fwhm_mm_ideal,diffusivity:e.thermal_diffusivity_mm2_s,heatRate:e.adiabatic_heating_rate_c_s,
    heating:e.adiabatic_rise_c_unvalidated,demoRise:e.demo_temperature_rise_c,source:'python_model'};
}
