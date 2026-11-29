export const VITAL_BOUNDS = {
  heartRate: { min: 30, max: 250, unit: 'bpm', label: 'Mạch (Nhịp tim)' },
  systolicBp: { min: 60, max: 260, unit: 'mmHg', label: 'Huyết áp tâm thu (SYS)' },
  diastolicBp: { min: 35, max: 150, unit: 'mmHg', label: 'Huyết áp tâm trương (DIA)' },
  pulsePressureMin: 15,
  temperature: { min: 34.0, max: 43.0, unit: '°C', label: 'Nhiệt độ cơ thể' },
  spo2: { min: 50, max: 100, unit: '%', label: 'SpO2' },
  respiratoryRate: { min: 6, max: 60, unit: 'lần/phút', label: 'Nhịp thở' },
  heightCm: { min: 30, max: 250, unit: 'cm', label: 'Chiều cao' },
  weightKg: { min: 1.0, max: 300.0, unit: 'kg', label: 'Cân nặng' },
  bmi: { min: 8.0, max: 80.0, unit: 'kg/m²', label: 'BMI' },
};

export function blockInvalidNumberKey(e) {
  if (['-', 'e', 'E', '+'].includes(e.key)) {
    e.preventDefault();
  }
}

export function validateVitals(vitals = {}, options = {}) {
  const { requireExamVitals = false, requireBodyMetrics = false } = options;
  const errors = {};
  const panicWarnings = [];

  const parseNum = (val) => {
    if (val === undefined || val === null || String(val).trim() === '') return null;
    const n = Number(String(val).replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  };

  const hr = parseNum(vitals.heartRate);
  if (hr === null) {
    if (requireExamVitals) {
      errors.heartRate = 'Vui lòng nhập Mạch / Nhịp tim (30 – 250 bpm).';
    }
  } else if (Number.isNaN(hr) || hr < VITAL_BOUNDS.heartRate.min || hr > VITAL_BOUNDS.heartRate.max) {
    errors.heartRate = 'Mạch / Nhịp tim phải nằm trong khoảng sinh lý 30 – 250 bpm.';
  } else if (hr < 40 || hr > 130) {
    panicWarnings.push(`Mạch nguy kịch (${hr} bpm) theo thang NEWS2 (< 40 hoặc > 130 bpm).`);
  }

  let sys = parseNum(vitals.systolicBp ?? vitals.bloodPressureSystolic);
  let dia = parseNum(vitals.diastolicBp ?? vitals.bloodPressureDiastolic);

  if (sys === null && dia === null && vitals.bloodPressure && String(vitals.bloodPressure).trim() !== '') {
    const bpStr = String(vitals.bloodPressure).trim();
    const match = bpStr.match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
    if (!match) {
      errors.bloodPressure = 'Huyết áp phải đúng định dạng Tâm thu/Tâm trương (VD: 120/80).';
    } else {
      sys = Number(match[1]);
      dia = Number(match[2]);
    }
  }

  if (!errors.bloodPressure) {
    if (sys === null && dia === null) {
      if (requireExamVitals) {
        errors.bloodPressure = 'Vui lòng nhập đầy đủ Huyết áp tâm thu và tâm trương (VD: 120/80 mmHg).';
      }
    } else if (sys === null || dia === null) {
      errors.bloodPressure = 'Phải nhập đầy đủ cả Huyết áp tâm thu và tâm trương.';
    } else {
      if (Number.isNaN(sys) || sys < VITAL_BOUNDS.systolicBp.min || sys > VITAL_BOUNDS.systolicBp.max) {
        errors.systolicBp = 'Huyết áp tâm thu (SYS) phải từ 60 – 260 mmHg.';
      }
      if (Number.isNaN(dia) || dia < VITAL_BOUNDS.diastolicBp.min || dia > VITAL_BOUNDS.diastolicBp.max) {
        errors.diastolicBp = 'Huyết áp tâm trương (DIA) phải từ 35 – 150 mmHg.';
      }
      if (!errors.systolicBp && !errors.diastolicBp && sys < dia + VITAL_BOUNDS.pulsePressureMin) {
        errors.bloodPressure = 'Huyết áp không hợp lệ: Tâm thu phải lớn hơn Tâm trương ít nhất 15 mmHg.';
      }
      if (!errors.systolicBp && !errors.diastolicBp && !errors.bloodPressure) {
        if (sys < 90 || sys >= 180 || dia >= 120) {
          panicWarnings.push(`Huyết áp nguy kịch (${sys}/${dia} mmHg) cần xử trí y khoa khẩn cấp.`);
        }
      }
    }
  }

  const temp = parseNum(vitals.temperature);
  if (temp === null) {
    if (requireExamVitals) {
      errors.temperature = 'Vui lòng nhập Nhiệt độ cơ thể (34.0 – 43.0 °C).';
    }
  } else if (Number.isNaN(temp) || temp < VITAL_BOUNDS.temperature.min || temp > VITAL_BOUNDS.temperature.max) {
    errors.temperature = 'Nhiệt độ cơ thể sống phải nằm trong khoảng 34.0 – 43.0 °C.';
  } else if (temp < 35.0 || temp >= 39.1) {
    panicWarnings.push(`Thân nhiệt bất thường nguy kịch (${temp} °C — hạ thân nhiệt < 35.0°C hoặc sốt cao ≥ 39.1°C).`);
  }

  const spo2 = parseNum(vitals.spo2);
  if (spo2 === null) {
    if (requireExamVitals) {
      errors.spo2 = 'Vui lòng nhập SpO2 (50 – 100%).';
    }
  } else if (Number.isNaN(spo2) || spo2 < VITAL_BOUNDS.spo2.min || spo2 > VITAL_BOUNDS.spo2.max) {
    errors.spo2 = 'Độ bão hòa Oxy máu (SpO2) phải từ 50 – 100%.';
  } else if (spo2 < 92) {
    panicWarnings.push(`Cảnh báo suy hô hấp: SpO2 thấp nguy kịch (${spo2}% < 92%).`);
  }

  const rr = parseNum(vitals.respiratoryRate);
  if (rr !== null) {
    if (Number.isNaN(rr) || rr < VITAL_BOUNDS.respiratoryRate.min || rr > VITAL_BOUNDS.respiratoryRate.max) {
      errors.respiratoryRate = 'Nhịp thở phải nằm trong khoảng 6 – 60 lần/phút.';
    } else if (rr <= 8 || rr >= 25) {
      panicWarnings.push(`Nhịp thở nguy kịch (${rr} lần/phút).`);
    }
  }

  const h = parseNum(vitals.heightCm);
  if (h === null) {
    if (requireBodyMetrics) {
      errors.heightCm = 'Vui lòng nhập Chiều cao (30 – 250 cm).';
    }
  } else if (Number.isNaN(h) || h < VITAL_BOUNDS.heightCm.min || h > VITAL_BOUNDS.heightCm.max) {
    errors.heightCm = 'Chiều cao phải nằm trong khoảng 30 – 250 cm.';
  }

  const w = parseNum(vitals.weightKg);
  if (w === null) {
    if (requireBodyMetrics) {
      errors.weightKg = 'Vui lòng nhập Cân nặng (1.0 – 300.0 kg).';
    }
  } else if (Number.isNaN(w) || w < VITAL_BOUNDS.weightKg.min || w > VITAL_BOUNDS.weightKg.max) {
    errors.weightKg = 'Cân nặng phải nằm trong khoảng 1.0 – 300.0 kg.';
  }

  if (h !== null && w !== null && !errors.heightCm && !errors.weightKg) {
    const bmi = w / Math.pow(h / 100, 2);
    if (bmi < VITAL_BOUNDS.bmi.min || bmi > VITAL_BOUNDS.bmi.max) {
      errors.bmi = `Tỷ lệ Chiều cao / Cân nặng không hợp lý về mặt sinh học (BMI = ${bmi.toFixed(1)} nằm ngoài ngưỡng 8.0 – 80.0).`;
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    firstError: Object.values(errors)[0] || null,
    panicWarnings,
  };
}
