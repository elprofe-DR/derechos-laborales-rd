(function () {
  'use strict';

  // ======================================================================
  // 1. CONSTANTES, FECHAS LOCALES Y FORMATEO RD$
  // ======================================================================
  var STORAGE_KEY = 'derechos_laborales_rd_cases_v1';
  var DAILY_SALARY_DIVISOR = 23.83;

  var LEGAL_DISCLAIMER =
    'AVISO IMPORTANTE: Esta herramienta genera cálculos estimados y borradores informativos ' +
    'basados en el Código de Trabajo de la República Dominicana (Ley 16-92). NO constituye ' +
    'asesoría legal, NO presenta trámites ante el Ministerio de Trabajo ni ante los tribunales, ' +
    'y NO sustituye la orientación de un abogado laboralista.';

  var TERMINATION_TYPES = {
    desahucio_empleador: 'Desahucio del empleador (sin alegar falta)',
    despido_justificado: 'Despido alegado justificado por el empleador',
    dimision_trabajador: 'Dimisión del trabajador (por falta del empleador)',
    renuncia_trabajador: 'Renuncia / desahucio del trabajador',
    mutuo_acuerdo: 'Mutuo acuerdo',
    otro: 'Otro motivo'
  };

  var STEP_TITLES = {
    1: 'Paso 1 de 5: Datos del trabajador y empleador',
    2: 'Paso 2 de 5: Fechas, salario y terminación',
    3: 'Paso 3 de 5: Derechos adicionales, hechos y pruebas',
    4: 'Paso 4 de 5: Cálculo estimado y alerta de plazos',
    5: 'Paso 5 de 5: Generador de documentos'
  };

  var MONTHS_ES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

  function round2(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  }

  function formatRD(amount) {
    var val = round2(amount);
    var parts = val.toFixed(2).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return 'RD$ ' + parts.join('.');
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function daysInMonth(year, month1Based) {
    return new Date(year, month1Based, 0).getDate();
  }

  function parseIsoDate(str) {
    if (typeof str !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return null;
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);
    if (mo < 1 || mo > 12) return null;
    if (d < 1 || d > daysInMonth(y, mo)) return null;
    return new Date(y, mo - 1, d);
  }

  function toIsoDate(dt) {
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var d = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function getTodayLocal() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function formatDateEs(dt) {
    return dt.getDate() + ' de ' + MONTHS_ES[dt.getMonth()] + ' de ' + dt.getFullYear();
  }

  function addDays(baseDate, days) {
    return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  }

  function addMonths(baseDate, monthsToAdd) {
    var totalMonths = baseDate.getFullYear() * 12 + baseDate.getMonth() + monthsToAdd;
    var targetYear = Math.floor(totalMonths / 12);
    var targetMonth0 = totalMonths % 12;
    var maxDay = daysInMonth(targetYear, targetMonth0 + 1);
    return new Date(targetYear, targetMonth0, Math.min(baseDate.getDate(), maxDay));
  }

  function diffDays(startDt, endDt) {
    var utc1 = Date.UTC(startDt.getFullYear(), startDt.getMonth(), startDt.getDate());
    var utc2 = Date.UTC(endDt.getFullYear(), endDt.getMonth(), endDt.getDate());
    return Math.round((utc2 - utc1) / 86400000);
  }

  function calculateTenure(startDate, endDate) {
    if (diffDays(startDate, endDate) < 0) {
      throw new Error('La fecha de salida no puede ser anterior a la fecha de inicio.');
    }

    var years = endDate.getFullYear() - startDate.getFullYear();
    var months = endDate.getMonth() - startDate.getMonth();
    var days = endDate.getDate() - startDate.getDate();

    if (days < 0) {
      var lastDayEnd = daysInMonth(endDate.getFullYear(), endDate.getMonth() + 1);
      if (endDate.getDate() === lastDayEnd && startDate.getDate() > endDate.getDate()) {
        days = 0;
      } else {
        var prevMonth = endDate.getMonth();
        var prevYear = endDate.getFullYear();
        if (prevMonth === 0) {
          prevMonth = 12;
          prevYear -= 1;
        }
        var daysPrev = daysInMonth(prevYear, prevMonth);
        var effectiveStartDay = Math.min(startDate.getDate(), daysPrev);
        days = daysPrev - effectiveStartDay + endDate.getDate();
        months -= 1;
      }
    }

    if (months < 0) {
      months += 12;
      years -= 1;
    }

    return { years: years, months: months, days: days, totalDays: diffDays(startDate, endDate) };
  }

  // ======================================================================
  // 2. MOTOR DE CÁLCULO LABORAL RD (CÓDIGO DE TRABAJO · LEY 16-92)
  // ======================================================================
  function getSampleLaborCase() {
    var today = getTodayLocal();
    var endDt = addDays(today, -12);
    var startDt = new Date(endDt.getFullYear() - 3, Math.max(0, endDt.getMonth() - 4), 15);
    if (diffDays(startDt, endDt) <= 0) {
      startDt = addDays(endDt, -1200);
    }
    return {
      case_name: 'Ejemplo: Desahucio sin preaviso - María Pérez',
      procedure_id: 'reclamo_prestaciones_rd',
      trabajador_nombre: 'María Elena Pérez Gómez',
      trabajador_cedula: '001-1234567-8',
      trabajador_domicilio: 'Calle Las Mercedes #45, Gazcue, Santo Domingo, D.N.',
      trabajador_telefono: '809-555-0192',
      trabajador_correo: 'maria.perez@ejemplo.local',
      trabajador_puesto: 'Ejecutiva de Ventas',
      empleador_nombre: 'Comercial Horizonte del Caribe, S.R.L.',
      empleador_rnc: '1-31-98765-4',
      empleador_direccion: 'Av. Winston Churchill #110, Piantini, Santo Domingo, D.N.',
      empleador_representante: 'Carlos Manuel Rodríguez (Gerente General)',
      fecha_ingreso: toIsoDate(startDt),
      fecha_terminacion: toIsoDate(endDt),
      salario_mensual: 42000,
      comisiones_mensuales: 6000,
      tipo_terminacion: 'desahucio_empleador',
      preaviso_dado: false,
      preaviso_dias_dados: 0,
      vacaciones_dias_disfrutados: 4,
      salario_ordinario_anual: 336000,
      tope_cinco_salarios_minimos: 0,
      salarios_pendientes: 18500,
      otros_montos: 0,
      otros_montos_descripcion: '',
      dias_retraso_art86: 2,
      hechos:
        'Laboré de manera continua como Ejecutiva de Ventas desde la fecha de ingreso indicada. ' +
        'En la fecha de terminación, la empresa me comunicó verbalmente el desahucio sin darme ' +
        'preaviso ni entregar el pago de mis prestaciones laborales y derechos adquiridos dentro ' +
        'del plazo legal de diez (10) días.',
      pruebas_seleccionadas: [
        'Carta de trabajo o contrato laboral',
        'Volantes de pago, recibos o transferencias bancarias',
        'Historial de cotización en TSS',
        'Mensajes de WhatsApp o correos electrónicos'
      ],
      pruebas_adicionales: 'Testimonio de dos compañeros del departamento de ventas.'
    };
  }

  function validateLaborCase(data) {
    var errors = [];
    if (!String(data.trabajador_nombre || '').trim()) {
      errors.push('El nombre completo del trabajador es obligatorio.');
    }
    if (!String(data.empleador_nombre || '').trim()) {
      errors.push('El nombre o razón social del empleador es obligatorio.');
    }

    var startDt = parseIsoDate(data.fecha_ingreso);
    var endDt = parseIsoDate(data.fecha_terminacion);
    if (!startDt) errors.push('Ingresa una fecha de inicio válida.');
    if (!endDt) errors.push('Ingresa una fecha de salida válida.');
    if (startDt && endDt && diffDays(startDt, endDt) < 0) {
      errors.push('La fecha de salida no puede ser anterior a la fecha de inicio.');
    }

    if (!TERMINATION_TYPES[data.tipo_terminacion]) {
      errors.push('Selecciona un tipo de terminación válido.');
    }

    if (isNaN(Number(data.salario_mensual)) || Number(data.salario_mensual) <= 0) {
      errors.push('El salario mensual ordinario promedio debe ser mayor que cero.');
    }

    return { valid: errors.length === 0, errors: errors };
  }

  function calculatePreavisoDays(tenure) {
    if (tenure.years >= 1) return { days: 28, rule: '1 año o más de servicio = 28 días de salario.' };
    if (tenure.months > 6 || (tenure.months === 6 && tenure.days > 0)) {
      return { days: 14, rule: 'Más de 6 meses y menos de 1 año = 14 días de salario.' };
    }
    if (tenure.months >= 3) return { days: 7, rule: 'De 3 a 6 meses de servicio = 7 días de salario.' };
    return { days: 0, rule: 'Menos de 3 meses de servicio = 0 días de preaviso.' };
  }

  function calculateCesantiaDays(tenure) {
    var y = tenure.years;
    var m = tenure.months;
    var d = tenure.days;

    if (y === 0) {
      if (m < 3) return { days: 0, rule: 'Menos de 3 meses = 0 días de cesantía.' };
      if (m < 6 || (m === 6 && d === 0)) return { days: 6, rule: 'De 3 a 6 meses = 6 días de cesantía.' };
      return { days: 13, rule: 'Más de 6 meses a menos de 1 año = 13 días de cesantía.' };
    }

    var rate = y < 5 ? 21 : 23;
    var baseDays = y * rate;
    var fracDays = 0;
    var fracText = 'fracción menor o igual a 3 meses (+0 días)';

    if (m > 6 || (m === 6 && d > 0)) {
      fracDays = 13;
      fracText = 'fracción mayor de 6 meses (+13 días)';
    } else if (m > 3 || (m === 3 && d > 0)) {
      fracDays = 6;
      fracText = 'fracción mayor de 3 a 6 meses (+6 días)';
    }

    return {
      days: baseDays + fracDays,
      rule: y + ' año(s) × ' + rate + ' días (' + baseDays + ') + ' + fracText + ' = ' + (baseDays + fracDays) + ' días.'
    };
  }

  function calculateVacationDays(tenure) {
    var y = tenure.years;
    var m = tenure.months;
    var propMap = { 5: 6, 6: 7, 7: 8, 8: 9, 9: 10, 10: 11, 11: 12 };

    if (y >= 5) {
      return { days: 18, rule: '5 años o más de servicio = 18 días de vacaciones.' };
    }
    if (y >= 1) {
      return { days: 14, rule: 'De 1 a menos de 5 años = 14 días de vacaciones.' };
    }
    if (propMap[m]) {
      return { days: propMap[m], rule: 'Escala proporcional (' + m + ' meses trabajados) = ' + propMap[m] + ' días.' };
    }
    return { days: 0, rule: 'Menos de 5 meses trabajados = 0 días en escala proporcional.' };
  }

  function calculatePrescriptionDeadlines(endDate) {
    var ref = getTodayLocal();
    var d2 = addMonths(endDate, 2);
    var d3 = addMonths(endDate, 3);
    return {
      twoMonths: {
        dateEs: formatDateEs(d2),
        daysRemaining: diffDays(ref, d2),
        description: 'Despido, dimisión, desahucio y auxilio de cesantía (Art. 702).'
      },
      threeMonths: {
        dateEs: formatDateEs(d3),
        daysRemaining: diffDays(ref, d3),
        description: 'Otras acciones derivadas del contrato de trabajo (Art. 703).'
      }
    };
  }

  function calculateLaborClaim(data) {
    var check = validateLaborCase(data);
    if (!check.valid) {
      var err = new Error('Datos inválidos');
      err.details = check.errors;
      throw err;
    }

    var startDate = parseIsoDate(data.fecha_ingreso);
    var endDate = parseIsoDate(data.fecha_terminacion);
    var tenure = calculateTenure(startDate, endDate);

    var salarioMensual = round2(data.salario_mensual);
    var comisiones = round2(data.comisiones_mensuales);
    var salarioBaseMensual = round2(salarioMensual + comisiones);
    var salarioDiario = round2(salarioBaseMensual / DAILY_SALARY_DIVISOR);

    var tipo = data.tipo_terminacion;
    var preavisoDado = Boolean(data.preaviso_dado);
    var preavisoDiasDados = preavisoDado ? Math.max(0, Math.floor(Number(data.preaviso_dias_dados || 0))) : 0;
    var vacDisfrutadas = Math.max(0, Math.floor(Number(data.vacaciones_dias_disfrutados || 0)));
    var salarioAnual = round2(data.salario_ordinario_anual);
    var topeNavidad = round2(data.tope_cinco_salarios_minimos);
    var salariosPendientes = round2(data.salarios_pendientes);
    var otrosMontos = round2(data.otros_montos);
    var otrosDesc = String(data.otros_montos_descripcion || '').trim();
    var diasRetraso = Math.max(0, Math.floor(Number(data.dias_retraso_art86 || 0)));

    // 1. Preaviso
    var preavisoCalc = calculatePreavisoDays(tenure);
    var preavisoNetDays = Math.max(0, preavisoCalc.days - preavisoDiasDados);
    var preavisoAmount = round2(preavisoNetDays * salarioDiario);
    var preavisoStatus = 'no_aplica';
    var preavisoRule = '';

    if (tipo === 'desahucio_empleador') {
      preavisoStatus = 'exigible';
      preavisoRule = preavisoCalc.rule + ' Días dados: ' + preavisoDiasDados + '. Pendientes: ' + preavisoNetDays + '.';
    } else if (tipo === 'despido_justificado' || tipo === 'dimision_trabajador') {
      preavisoStatus = 'condicional';
      preavisoRule = 'Condicional (' + (tipo === 'despido_justificado' ? 'si el despido se declara injustificado' : 'si la dimisión se declara justificada') + '): ' + preavisoCalc.rule;
    } else {
      preavisoNetDays = 0;
      preavisoAmount = 0;
      preavisoRule = 'No aplica en renuncia del trabajador, mutuo acuerdo u otro motivo.';
    }

    // 2. Cesantía
    var cesantiaCalc = calculateCesantiaDays(tenure);
    var cesantiaDays = cesantiaCalc.days;
    var cesantiaAmount = round2(cesantiaDays * salarioDiario);
    var cesantiaStatus = 'no_aplica';
    var cesantiaRule = '';

    if (tipo === 'desahucio_empleador') {
      cesantiaStatus = 'exigible';
      cesantiaRule = cesantiaCalc.rule;
    } else if (tipo === 'despido_justificado' || tipo === 'dimision_trabajador') {
      cesantiaStatus = 'condicional';
      cesantiaRule = 'Condicional (' + (tipo === 'despido_justificado' ? 'si el despido se declara injustificado' : 'si la dimisión se declara justificada') + '): ' + cesantiaCalc.rule;
    } else {
      cesantiaDays = 0;
      cesantiaAmount = 0;
      cesantiaRule = 'No aplica cesantía legal en renuncia voluntaria, mutuo acuerdo u otro motivo.';
    }

    // 3. Vacaciones
    var vacCalc = calculateVacationDays(tenure);
    var vacNetDays = Math.max(0, vacCalc.days - vacDisfrutadas);
    var vacAmount = round2(vacNetDays * salarioDiario);
    var vacRule = 'Derecho adquirido. ' + vacCalc.rule + ' Disfrutados: ' + vacDisfrutadas + '. Pendientes: ' + vacNetDays + '.';

    // 4. Salario de Navidad
    var navBruto = round2(salarioAnual / 12);
    var navAmount = (topeNavidad > 0 && navBruto > topeNavidad) ? topeNavidad : navBruto;
    var navRule = 'Derecho adquirido. ' + formatRD(salarioAnual) + ' ÷ 12 = ' + formatRD(navBruto) +
      (topeNavidad > 0 ? ' (tope ingresado: ' + formatRD(topeNavidad) + ').' : ' (tope legal: 5 salarios mínimos).');

    // 5. Art. 86
    var paymentDeadline10d = addDays(endDate, 10);
    var art86Applicable = tipo === 'desahucio_empleador' || tipo === 'despido_justificado' || tipo === 'dimision_trabajador';
    var art86Amount = (art86Applicable && diasRetraso > 0) ? round2(diasRetraso * salarioDiario) : 0;

    var items = [
      { key: 'preaviso', label: 'Preaviso (Art. 76)', days: preavisoNetDays, amount: preavisoAmount, status: preavisoStatus, rule: preavisoRule },
      { key: 'cesantia', label: 'Auxilio de cesantía (Art. 80)', days: cesantiaDays, amount: cesantiaAmount, status: cesantiaStatus, rule: cesantiaRule },
      { key: 'vacaciones', label: 'Vacaciones no disfrutadas (Arts. 177 y 180)', days: vacNetDays, amount: vacAmount, status: 'exigible', rule: vacRule },
      { key: 'salario_navidad', label: 'Salario de Navidad proporcional (Art. 219)', days: null, amount: navAmount, status: 'exigible', rule: navRule },
      { key: 'salarios_pendientes', label: 'Salarios pendientes de pago', days: null, amount: salariosPendientes, status: 'exigible', rule: 'Salarios trabajados pendientes.' },
      { key: 'otros_montos', label: otrosDesc ? 'Otros montos (' + otrosDesc + ')' : 'Otros montos adeudados', days: null, amount: otrosMontos, status: 'exigible', rule: 'Horas extras, bonificaciones o montos acordados.' }
    ];

    var totalExigible = round2(items.reduce(function (acc, it) { return acc + (it.status === 'exigible' ? it.amount : 0); }, 0));
    var totalCondicional = round2(items.reduce(function (acc, it) { return acc + (it.status === 'condicional' ? it.amount : 0); }, 0));

    return {
      termination_type: tipo,
      termination_label: TERMINATION_TYPES[tipo],
      start_date_es: formatDateEs(startDate),
      end_date_es: formatDateEs(endDate),
      tenure_text: tenure.years + ' año(s), ' + tenure.months + ' mes(es) y ' + tenure.days + ' día(s)',
      salary: {
        salario_mensual: salarioMensual,
        comisiones_mensuales: comisiones,
        salario_base_mensual: salarioBaseMensual,
        salario_diario: salarioDiario
      },
      items: items,
      totals: {
        exigible: totalExigible,
        condicional: totalCondicional,
        con_condicional: round2(totalExigible + totalCondicional),
        art86_retraso: art86Amount
      },
      art86: {
        applicable: art86Applicable,
        payment_deadline_10d_es: formatDateEs(paymentDeadline10d),
        dias_retraso: diasRetraso,
        monto_estimado: art86Amount
      },
      prescriptions: calculatePrescriptionDeadlines(endDate)
    };
  }

  // ======================================================================
  // 3. GENERADOR DE DOCUMENTOS (CARTA, CONCILIACIÓN, EVIDENCIAS, DEMANDA)
  // ======================================================================
  function buildStandaloneDocHtml(title, subtitle, bodyHtml) {
    return (
      '<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="UTF-8" />\n<title>' + escapeHtml(title) + '</title>\n' +
      '<style>body{font-family:Georgia,serif;color:#111827;line-height:1.6;max-width:800px;margin:24px auto;padding:0 18px;}' +
      'h1{font-size:20px;color:#0f2942;border-bottom:2px solid #0f2942;padding-bottom:6px;}' +
      'h2{font-size:15.5px;color:#0f2942;margin-top:18px;}' +
      '.print-subtitle{font-family:Arial,sans-serif;font-size:12.5px;color:#4b5563;margin-bottom:14px;}' +
      'table{width:100%;border-collapse:collapse;margin:10px 0;font-family:Arial,sans-serif;font-size:13px;}' +
      'th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}th{background:#f1f5f9;}' +
      '.num{text-align:right;}.print-box{border:1px solid #cbd5e1;background:#f8fafc;padding:10px 12px;margin:10px 0;}' +
      '.print-disclaimer{margin-top:22px;padding:10px;border-left:4px solid #b45309;background:#fffbeb;font-family:Arial,sans-serif;font-size:11.5px;color:#78350f;}</style>\n' +
      '</head>\n<body>\n<h1>' + escapeHtml(title) + '</h1>\n<div class="print-subtitle">' + escapeHtml(subtitle) + '</div>\n' +
      bodyHtml + '\n<div class="print-disclaimer">' + escapeHtml(LEGAL_DISCLAIMER) + '</div>\n</body>\n</html>'
    );
  }

  function generateLaborDocuments(data, calc) {
    var res = calc || calculateLaborClaim(data);
    var todayEs = formatDateEs(getTodayLocal());

    var tNombre = String(data.trabajador_nombre || '').trim();
    var tCedula = String(data.trabajador_cedula || '').trim() || '[Indicar cédula]';
    var tDom = String(data.trabajador_domicilio || '').trim() || '[Indicar domicilio completo]';
    var tTel = String(data.trabajador_telefono || '').trim() || '[Indicar teléfono]';
    var tCorreo = String(data.trabajador_correo || '').trim() || '[Indicar correo]';
    var tPuesto = String(data.trabajador_puesto || '').trim() || '[Indicar puesto]';

    var eNombre = String(data.empleador_nombre || '').trim();
    var eRnc = String(data.empleador_rnc || '').trim() || '[RNC si se conoce]';
    var eDir = String(data.empleador_direccion || '').trim() || '[Indicar dirección del empleador]';
    var eRep = String(data.empleador_representante || '').trim() || 'Gerencia de Recursos Humanos / A quien corresponda';

    var hechos = String(data.hechos || '').trim() ||
      ('El/la trabajador(a) laboró como ' + tPuesto + ' desde el ' + res.start_date_es + ' hasta el ' + res.end_date_es +
       ', finalizando la relación por ' + res.termination_label.toLowerCase() + '.');

    var pruebasSel = Array.isArray(data.pruebas_seleccionadas) ? data.pruebas_seleccionadas : [];
    var pruebasExtra = String(data.pruebas_adicionales || '').trim();

    var txtRows = [];
    var htmlRows = [];
    res.items.forEach(function (item) {
      var st = item.status === 'exigible' ? 'Exigible' : (item.status === 'condicional' ? 'Condicional' : 'No aplica');
      var dTxt = item.days != null ? (item.days + ' días') : 'N/A';
      txtRows.push('- ' + item.label + ' [' + st + '] | Días: ' + dTxt + ' | Monto: ' + formatRD(item.amount));
      htmlRows.push(
        '<tr><td><strong>' + escapeHtml(item.label) + '</strong><br/><small>' + escapeHtml(item.rule) + '</small></td>' +
        '<td>' + escapeHtml(st) + '</td><td class="num">' + escapeHtml(dTxt) + '</td>' +
        '<td class="num"><strong>' + escapeHtml(formatRD(item.amount)) + '</strong></td></tr>'
      );
    });

    var itemsTxt = txtRows.join('\n');
    var itemsTableHtml =
      '<table><thead><tr><th>Concepto</th><th>Estado</th><th class="num">Días</th><th class="num">Monto</th></tr></thead>' +
      '<tbody>' + htmlRows.join('') + '</tbody></table>';

    var totalRef = res.totals.condicional > 0 ? res.totals.con_condicional : res.totals.exigible;

    // 1. Carta de reclamación al empleador
    var cartaTxt =
      todayEs + '\n\nSeñores:\n' + eNombre + '\nAtención: ' + eRep + '\nDirección: ' + eDir + '\nRNC: ' + eRnc + '\n\n' +
      'ASUNTO: RECLAMACIÓN FORMAL DE PRESTACIONES LABORALES Y DERECHOS ADQUIRIDOS\n\n' +
      'Distinguidos señores:\n\nQuien suscribe, ' + tNombre + ', cédula núm. ' + tCedula + ', domiciliado(a) en ' + tDom +
      ', teléfono ' + tTel + ', correo ' + tCorreo + ', solicita el pago de las prestaciones laborales y derechos adquiridos ' +
      'correspondientes al contrato de trabajo vigente desde el ' + res.start_date_es + ' hasta el ' + res.end_date_es +
      ' (' + res.tenure_text + '), en el cargo de ' + tPuesto + '.\n\n' +
      'RESUMEN DE HECHOS:\n' + hechos + '\n\n' +
      'DETALLE ESTIMADO (Ley 16-92):\n' + itemsTxt + '\n\n' +
      'MONTO TOTAL DE REFERENCIA: ' + formatRD(totalRef) + '\n' +
      '(Sin perjuicio de los ajustes legales aplicables ni de lo previsto en el artículo 86 del Código de Trabajo).\n\n' +
      'Agradezco su respuesta y pago dentro de cinco (5) días laborables. De no lograrse acuerdo, solicitaré audiencia de ' +
      'conciliación ante el Ministerio de Trabajo y ejerceré las acciones legales correspondientes.\n\n' +
      'Atentamente,\n\n_________________________________________\n' + tNombre + '\nCédula: ' + tCedula + ' | Tel.: ' + tTel +
      '\n\nAcuse de recibido (nombre, firma, fecha y sello): ____________________________________\n';

    var cartaBody =
      '<p><strong>Fecha:</strong> ' + escapeHtml(todayEs) + '</p>' +
      '<p><strong>Señores:</strong> ' + escapeHtml(eNombre) + '<br/><strong>Atención:</strong> ' + escapeHtml(eRep) +
      '<br/><strong>Dirección:</strong> ' + escapeHtml(eDir) + '<br/><strong>RNC:</strong> ' + escapeHtml(eRnc) + '</p>' +
      '<p><strong>ASUNTO:</strong> Reclamación formal de prestaciones laborales y derechos adquiridos.</p>' +
      '<p>Quien suscribe, <strong>' + escapeHtml(tNombre) + '</strong>, cédula ' + escapeHtml(tCedula) +
      ', domiciliado(a) en ' + escapeHtml(tDom) + ', teléfono ' + escapeHtml(tTel) +
      ', requiere formalmente el pago de las prestaciones laborales y derechos adquiridos derivados de la relación laboral del ' +
      '<strong>' + escapeHtml(res.start_date_es) + '</strong> al <strong>' + escapeHtml(res.end_date_es) + '</strong> (' +
      escapeHtml(res.tenure_text) + '), en el puesto de <strong>' + escapeHtml(tPuesto) + '</strong>.</p>' +
      '<h2>Hechos</h2><p>' + escapeHtml(hechos) + '</p>' +
      '<h2>Conceptos estimados</h2>' + itemsTableHtml +
      '<p><strong>Monto estimado de referencia:</strong> ' + escapeHtml(formatRD(totalRef)) + '</p>' +
      '<p>Solicito respuesta y pago en un plazo de cinco (5) días laborables. De lo contrario, acudiré ante el Ministerio de Trabajo para solicitar conciliación y ejerceré las vías legales correspondientes.</p>' +
      '<p style="margin-top:32px;">_________________________________________<br/><strong>' + escapeHtml(tNombre) + '</strong><br/>Cédula: ' + escapeHtml(tCedula) + '</p>' +
      '<p><em>Acuse de recibido por el empleador:</em> ____________________________________</p>';

    // 2. Solicitud de conciliación ante el Ministerio de Trabajo
    var conciliacionTxt =
      todayEs + '\n\nA LA: REPRESENTACIÓN LOCAL DE TRABAJO / MINISTERIO DE TRABAJO\nJurisdicción: [Indicar municipio o provincia]\n\n' +
      'ASUNTO: SOLICITUD DE AUDIENCIA DE CONCILIACIÓN ADMINISTRATIVA LABORAL\n\n' +
      'Honorable Representante Local de Trabajo:\n\nQuien suscribe, ' + tNombre + ', cédula núm. ' + tCedula +
      ', domiciliado(a) en ' + tDom + ', teléfono ' + tTel + ', correo ' + tCorreo +
      ', solicita respetuosamente citar a audiencia de conciliación al empleador:\n' +
      '  - Empleador: ' + eNombre + ' (RNC: ' + eRnc + ')\n' +
      '  - Dirección: ' + eDir + '\n' +
      '  - Representante: ' + eRep + '\n\n' +
      'DATOS LABORALES:\n' +
      '  - Puesto: ' + tPuesto + '\n' +
      '  - Período: ' + res.start_date_es + ' al ' + res.end_date_es + ' (' + res.tenure_text + ')\n' +
      '  - Terminación: ' + res.termination_label + '\n' +
      '  - Salario mensual promedio: ' + formatRD(res.salary.salario_base_mensual) + '\n\n' +
      'CONCEPTOS A CONCILIAR:\n' + itemsTxt + '\nMonto estimado de referencia: ' + formatRD(totalRef) + '\n\n' +
      'HECHOS:\n' + hechos + '\n\n' +
      'Solicito fijar fecha y hora para la audiencia de conciliación conforme al Código de Trabajo (Ley 16-92).\n\n' +
      'Atentamente,\n\n_________________________________________\n' + tNombre + '\nCédula: ' + tCedula + ' | Tel.: ' + tTel + '\n';

    var conciliacionBody =
      '<p><strong>Fecha:</strong> ' + escapeHtml(todayEs) + '</p>' +
      '<p><strong>A la:</strong> Representación Local de Trabajo / Ministerio de Trabajo<br/><strong>Jurisdicción:</strong> [Indicar municipio o provincia]</p>' +
      '<p><strong>ASUNTO:</strong> Solicitud de audiencia de conciliación administrativa laboral.</p>' +
      '<p>Quien suscribe, <strong>' + escapeHtml(tNombre) + '</strong>, cédula ' + escapeHtml(tCedula) + ', domiciliado(a) en ' +
      escapeHtml(tDom) + ', teléfono ' + escapeHtml(tTel) + ', solicita citar a audiencia de conciliación al empleador:</p>' +
      '<div class="print-box"><strong>Empleador:</strong> ' + escapeHtml(eNombre) + ' | <strong>RNC:</strong> ' + escapeHtml(eRnc) +
      '<br/><strong>Dirección:</strong> ' + escapeHtml(eDir) + '<br/><strong>Representante:</strong> ' + escapeHtml(eRep) + '</div>' +
      '<h2>Conceptos a conciliar</h2>' + itemsTableHtml +
      '<h2>Exposición breve</h2><p>' + escapeHtml(hechos) + '</p>' +
      '<p style="margin-top:32px;">_________________________________________<br/><strong>' + escapeHtml(tNombre) + '</strong><br/>Cédula: ' + escapeHtml(tCedula) + '</p>';

    // 3. Lista de evidencias
    var checklist = [
      'Cédula de identidad del trabajador(a)',
      'Carta de trabajo o contrato laboral',
      'Volantes de pago, recibos o transferencias bancarias',
      'Historial de cotización en TSS',
      'Carta de desahucio, despido o dimisión',
      'Mensajes de WhatsApp o correos electrónicos',
      'Testigos (compañeros de trabajo u otras personas)',
      'Acuse de recibido de la carta de reclamación al empleador'
    ];

    var evLines = ['LISTA DE EVIDENCIAS Y PRUEBAS LABORALES', 'Fecha: ' + todayEs, '==============================================================', '', 'PRUEBAS MARCADAS EN TU CASO:'];
    if (pruebasSel.length) {
      pruebasSel.forEach(function (p) { evLines.push('  [X] ' + p); });
    } else {
      evLines.push('  (No marcaste pruebas en el Paso 3)');
    }
    if (pruebasExtra) evLines.push('  [X] Otras pruebas: ' + pruebasExtra);
    evLines.push('\nCHECKLIST COMPLETO PARA PREPARAR TU EXPEDIENTE:');
    checklist.forEach(function (item) {
      evLines.push('  [' + (pruebasSel.indexOf(item) !== -1 ? 'X' : ' ') + '] ' + item);
    });
    evLines.push('\nRECOMENDACIÓN:\n- Ordena los documentos cronológicamente y lleva original + 2 copias.\n- Anota nombre, cédula y teléfono de cada testigo.');
    var evidenciasTxt = evLines.join('\n');

    var evHtmlList = checklist.map(function (item) {
      var checked = pruebasSel.indexOf(item) !== -1;
      return '<li>' + (checked ? '&#9745; <strong>' + escapeHtml(item) + '</strong>' : '&#9744; ' + escapeHtml(item)) + '</li>';
    }).join('');
    if (pruebasExtra) evHtmlList += '<li>&#9745; <strong>Otras pruebas:</strong> ' + escapeHtml(pruebasExtra) + '</li>';
    var evidenciasBody =
      '<h2>Checklist de documentos y pruebas</h2><ul>' + evHtmlList + '</ul>' +
      '<div class="print-box"><strong>Consejo práctico:</strong> Guarda capturas legibles de conversaciones laborales, comprobantes bancarios y tu historial de cotización en la Tesorería de la Seguridad Social (TSS).</div>';

    // 4. Borrador de demanda laboral (Art. 509)
    var demandaTxt =
      'BORRADOR PREPARATORIO DE DEMANDA LABORAL (ARTÍCULO 509, LEY 16-92)\n' +
      'NOTA: Borrador informativo para revisar y completar con un abogado laboralista.\n' +
      '==============================================================\n\n' +
      '1. DESIGNACIÓN DEL TRIBUNAL (Art. 509, ord. 1):\n' +
      '   AL: JUZGADO DE TRABAJO DE [Indicar Distrito Judicial / Sala]\n\n' +
      '2. GENERALES DEL DEMANDANTE (Art. 509, ord. 2):\n' +
      '   Nombre: ' + tNombre + '\n   Cédula: ' + tCedula + '\n   Domicilio real: ' + tDom +
      '\n   Domicilio de elección / estudio del abogado: [Completar con tu abogado]\n   Teléfono / Correo: ' + tTel + ' / ' + tCorreo + '\n\n' +
      '3. GENERALES DEL DEMANDADO (Art. 509, ord. 3):\n' +
      '   Empleador: ' + eNombre + '\n   RNC: ' + eRnc + '\n   Dirección: ' + eDir + '\n   Representante: ' + eRep + '\n\n' +
      '4. OBJETO DE LA DEMANDA (Art. 509, ord. 4):\n' +
      '   Cobro de prestaciones laborales y derechos adquiridos derivados de ' + res.termination_label.toLowerCase() +
      ', por un monto estimado de referencia de ' + formatRD(totalRef) + ', más las indemnizaciones del Art. 86 si corresponden.\n\n' +
      '5. ENUNCIACIÓN DE HECHOS Y FUNDAMENTOS DE DERECHO (Art. 509, ord. 5):\n' +
      '   - Relación laboral como ' + tPuesto + ' del ' + res.start_date_es + ' al ' + res.end_date_es + ' (' + res.tenure_text + ').\n' +
      '   - Salario mensual promedio: ' + formatRD(res.salary.salario_base_mensual) + ' (diario: ' + formatRD(res.salary.salario_diario) + ').\n' +
      '   - Hechos: ' + hechos + '\n\n' +
      '   CONCEPTOS ESTIMADOS:\n' + itemsTxt + '\n\n' +
      '   BASE LEGAL REFERENCIAL:\n' +
      '   Código de Trabajo de la República Dominicana (Ley 16-92), Arts. 76, 80, 86, 177, 180, 219, 509 y siguientes.\n\n' +
      '6. FECHA Y FIRMA (Art. 509, ord. 6):\n' +
      '   En la ciudad de [Indicar ciudad], República Dominicana, el ' + todayEs + '.\n\n' +
      '   ___________________________________    ___________________________________\n' +
      '   ' + tNombre + ' (Demandante)           Abogado(a) apoderado(a)\n';

    var demandaBody =
      '<div class="print-box"><strong>Borrador guía (Art. 509, Ley 16-92):</strong> Este borrador debe ser revisado, completado y depositado por un abogado laboralista ante el Juzgado de Trabajo competente.</div>' +
      '<h2>1. Tribunal (Art. 509, ord. 1)</h2><p>AL: <strong>Juzgado de Trabajo de [Indicar Distrito Judicial / Sala]</strong></p>' +
      '<h2>2. Demandante (Art. 509, ord. 2)</h2><p><strong>Nombre:</strong> ' + escapeHtml(tNombre) + ' | <strong>Cédula:</strong> ' + escapeHtml(tCedula) +
      '<br/><strong>Domicilio:</strong> ' + escapeHtml(tDom) + '<br/><strong>Domicilio de elección:</strong> [Estudio profesional del abogado]</p>' +
      '<h2>3. Demandado (Art. 509, ord. 3)</h2><p><strong>Empleador:</strong> ' + escapeHtml(eNombre) + ' | <strong>RNC:</strong> ' + escapeHtml(eRnc) +
      '<br/><strong>Dirección:</strong> ' + escapeHtml(eDir) + '</p>' +
      '<h2>4. Objeto de la demanda (Art. 509, ord. 4)</h2><p>Cobro de prestaciones laborales y derechos adquiridos por un monto estimado de referencia de <strong>' + escapeHtml(formatRD(totalRef)) + '</strong>.</p>' +
      '<h2>5. Hechos y conceptos (Art. 509, ord. 5)</h2><p>' + escapeHtml(hechos) + '</p>' + itemsTableHtml +
      '<h2>6. Fecha y firma (Art. 509, ord. 6)</h2><p>República Dominicana, ' + escapeHtml(todayEs) + '.</p>' +
      '<p style="margin-top:32px;">___________________________________ &nbsp;&nbsp; ___________________________________<br/><strong>' + escapeHtml(tNombre) + '</strong> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Abogado(a) apoderado(a)</p>';

    function makeDoc(title, filename, txt, bodyHtml) {
      var subtitle = 'Emitido el ' + todayEs + ' · República Dominicana (Ley 16-92)';
      return {
        title: title,
        filename: filename,
        txt: txt,
        printBodyHtml: '<h1>' + escapeHtml(title) + '</h1><div class="print-subtitle">' + escapeHtml(subtitle) + '</div>' + bodyHtml + '<div class="print-disclaimer">' + escapeHtml(LEGAL_DISCLAIMER) + '</div>',
        html: buildStandaloneDocHtml(title, subtitle, bodyHtml)
      };
    }

    return {
      carta_reclamacion: makeDoc('1. Carta al empleador', '01_carta_reclamacion_empleador', cartaTxt, cartaBody),
      solicitud_conciliacion: makeDoc('2. Solicitud de conciliación (MT)', '02_solicitud_conciliacion_mt', conciliacionTxt, conciliacionBody),
      lista_evidencias: makeDoc('3. Lista de evidencias', '03_lista_de_evidencias', evidenciasTxt, evidenciasBody),
      borrador_demanda: makeDoc('4. Borrador de demanda (Art. 509)', '04_borrador_demanda_laboral', demandaTxt, demandaBody)
    };
  }

  // ======================================================================
  // 4. REGISTRO ESCALABLE DE TRÁMITES (PROCEDURES)
  // ======================================================================
  var PROCEDURES = {
    reclamo_prestaciones_rd: {
      id: 'reclamo_prestaciones_rd',
      name: 'Reclamo de prestaciones y derechos laborales',
      jurisdiction: 'República Dominicana',
      legalBasis: 'Código de Trabajo (Ley 16-92)',
      status: 'active',
      badge: 'Activo ahora',
      summary: 'Calculadora de preaviso, cesantía, vacaciones, salario de Navidad, control de plazos y 4 borradores legales.',
      validate: validateLaborCase,
      calculate: calculateLaborClaim,
      generateDocuments: generateLaborDocuments,
      sample: getSampleLaborCase
    },
    pension_alimentaria_rd: {
      id: 'pension_alimentaria_rd',
      name: 'Solicitud de pensión alimentaria',
      jurisdiction: 'República Dominicana',
      legalBasis: 'Ley 136-03',
      status: 'coming_soon',
      badge: 'Próximamente',
      summary: 'Organizador de gastos del menor, checklist de documentos y borrador de solicitud ante fiscalía o tribunal.'
    },
    reclamo_consumidor_rd: {
      id: 'reclamo_consumidor_rd',
      name: 'Reclamo de derechos del consumidor',
      jurisdiction: 'República Dominicana',
      legalBasis: 'Ley 358-05 (Pro Consumidor)',
      status: 'coming_soon',
      badge: 'Próximamente',
      summary: 'Reclamación formal al proveedor por garantía o cobro indebido y lista de soportes.'
    },
    deposito_alquiler_rd: {
      id: 'deposito_alquiler_rd',
      name: 'Devolución de depósito de alquiler',
      jurisdiction: 'República Dominicana',
      legalBasis: 'Normativa civil y alquileres',
      status: 'coming_soon',
      badge: 'Próximamente',
      summary: 'Acta de entrega de inmueble y carta de requerimiento de devolución de depósito.'
    }
  };

  // ======================================================================
  // 5. ALMACENAMIENTO LOCAL EN EL NAVEGADOR
  // ======================================================================
  var storage = {
    readAll: function () {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        var parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        return [];
      }
    },
    writeAll: function (list) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
        return true;
      } catch (e) {
        return false;
      }
    },
    save: function (procedureId, title, data, existingId) {
      var list = this.readAll();
      var now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      var id = existingId || ('caso_' + Date.now());
      var cleanTitle = String(title || '').trim() || 'Caso laboral sin título';
      var idx = list.findIndex(function (c) { return c.id === id; });

      var record = {
        id: id,
        procedure_id: procedureId,
        title: cleanTitle,
        data: data,
        created_at: idx >= 0 ? list[idx].created_at : now,
        updated_at: now
      };

      if (idx >= 0) list[idx] = record;
      else list.unshift(record);

      if (!this.writeAll(list)) throw new Error('No se pudo guardar en este navegador.');
      return record;
    },
    getById: function (id) {
      return this.readAll().find(function (c) { return c.id === id; }) || null;
    },
    remove: function (id) {
      return this.writeAll(this.readAll().filter(function (c) { return c.id !== id; }));
    }
  };

  // ======================================================================
  // 6. CONTROLADOR DE INTERFAZ Y EVENTOS
  // ======================================================================
  var state = {
    activeProcedureId: 'reclamo_prestaciones_rd',
    currentCaseId: null,
    currentStep: 1,
    lastCalculation: null,
    lastDocuments: null,
    activeDocKey: 'carta_reclamacion',
    confirmCallback: null
  };

  function $(id) { return document.getElementById(id); }

  var toastTimer = null;
  function showToast(msg, type) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'toast' + (type ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 3500);
  }

  function openConfirm(title, message, onConfirm) {
    $('confirmTitle').textContent = title;
    $('confirmMessage').textContent = message;
    state.confirmCallback = onConfirm;
    $('confirmModal').classList.remove('hidden');
  }

  function closeConfirm() {
    $('confirmModal').classList.add('hidden');
    state.confirmCallback = null;
  }

  function showValidationErrors(errors) {
    var box = $('validationBox');
    var list = $('validationErrors');
    if (!errors || !errors.length) {
      box.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    list.innerHTML = errors.map(function (e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('');
    box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function setToolView(viewName) {
    var isWizard = viewName === 'wizard';
    $('viewHome').classList.toggle('hidden', isWizard);
    $('viewWizard').classList.toggle('hidden', !isWizard);
  }

  function setStep(stepNum) {
    setToolView('wizard');
    state.currentStep = stepNum;
    showValidationErrors([]);

    document.querySelectorAll('.step-panel').forEach(function (panel) {
      panel.classList.toggle('hidden', Number(panel.dataset.step) !== stepNum);
    });

    document.querySelectorAll('.step-pill').forEach(function (pill) {
      var s = Number(pill.dataset.step);
      pill.classList.remove('current', 'done');
      if (s === stepNum) pill.classList.add('current');
      else if (s < stepNum) pill.classList.add('done');
    });

    var pct = stepNum * 20;
    $('progressLabel').textContent = STEP_TITLES[stepNum] || '';
    $('progressPercent').textContent = pct + '%';
    $('progressFill').style.width = pct + '%';
  }

  function collectFormData() {
    var checked = [];
    document.querySelectorAll('#pruebasCheckboxes input[type="checkbox"]:checked').forEach(function (cb) {
      checked.push(cb.value);
    });

    return {
      case_name: $('case_name').value.trim(),
      procedure_id: state.activeProcedureId,
      trabajador_nombre: $('trabajador_nombre').value.trim(),
      trabajador_cedula: $('trabajador_cedula').value.trim(),
      trabajador_domicilio: $('trabajador_domicilio').value.trim(),
      trabajador_telefono: $('trabajador_telefono').value.trim(),
      trabajador_correo: $('trabajador_correo').value.trim(),
      trabajador_puesto: $('trabajador_puesto').value.trim(),
      empleador_nombre: $('empleador_nombre').value.trim(),
      empleador_rnc: $('empleador_rnc').value.trim(),
      empleador_direccion: $('empleador_direccion').value.trim(),
      empleador_representante: $('empleador_representante').value.trim(),
      fecha_ingreso: $('fecha_ingreso').value,
      fecha_terminacion: $('fecha_terminacion').value,
      salario_mensual: Number($('salario_mensual').value || 0),
      comisiones_mensuales: Number($('comisiones_mensuales').value || 0),
      tipo_terminacion: $('tipo_terminacion').value,
      preaviso_dado: $('preaviso_dado').value === 'true',
      preaviso_dias_dados: Number($('preaviso_dias_dados').value || 0),
      vacaciones_dias_disfrutados: Number($('vacaciones_dias_disfrutados').value || 0),
      salario_ordinario_anual: Number($('salario_ordinario_anual').value || 0),
      tope_cinco_salarios_minimos: Number($('tope_cinco_salarios_minimos').value || 0),
      salarios_pendientes: Number($('salarios_pendientes').value || 0),
      otros_montos: Number($('otros_montos').value || 0),
      otros_montos_descripcion: $('otros_montos_descripcion').value.trim(),
      dias_retraso_art86: Number($('dias_retraso_art86').value || 0),
      hechos: $('hechos').value.trim(),
      pruebas_seleccionadas: checked,
      pruebas_adicionales: $('pruebas_adicionales').value.trim()
    };
  }

  function populateFormData(data) {
    var d = data || {};
    $('case_name').value = d.case_name || '';
    $('trabajador_nombre').value = d.trabajador_nombre || '';
    $('trabajador_cedula').value = d.trabajador_cedula || '';
    $('trabajador_domicilio').value = d.trabajador_domicilio || '';
    $('trabajador_telefono').value = d.trabajador_telefono || '';
    $('trabajador_correo').value = d.trabajador_correo || '';
    $('trabajador_puesto').value = d.trabajador_puesto || '';
    $('empleador_nombre').value = d.empleador_nombre || '';
    $('empleador_rnc').value = d.empleador_rnc || '';
    $('empleador_direccion').value = d.empleador_direccion || '';
    $('empleador_representante').value = d.empleador_representante || '';
    $('fecha_ingreso').value = d.fecha_ingreso || '';
    $('fecha_terminacion').value = d.fecha_terminacion || '';
    $('salario_mensual').value = d.salario_mensual || '';
    $('comisiones_mensuales').value = d.comisiones_mensuales || 0;
    $('tipo_terminacion').value = d.tipo_terminacion || 'desahucio_empleador';
    $('preaviso_dado').value = d.preaviso_dado ? 'true' : 'false';
    $('preaviso_dias_dados').value = d.preaviso_dias_dados || 0;
    $('vacaciones_dias_disfrutados').value = d.vacaciones_dias_disfrutados || 0;
    $('salario_ordinario_anual').value = d.salario_ordinario_anual || 0;
    $('tope_cinco_salarios_minimos').value = d.tope_cinco_salarios_minimos || 0;
    $('salarios_pendientes').value = d.salarios_pendientes || 0;
    $('otros_montos').value = d.otros_montos || 0;
    $('otros_montos_descripcion').value = d.otros_montos_descripcion || '';
    $('dias_retraso_art86').value = d.dias_retraso_art86 || 0;
    $('hechos').value = d.hechos || '';
    $('pruebas_adicionales').value = d.pruebas_adicionales || '';

    var sel = Array.isArray(d.pruebas_seleccionadas) ? d.pruebas_seleccionadas : [];
    document.querySelectorAll('#pruebasCheckboxes input[type="checkbox"]').forEach(function (cb) {
      cb.checked = sel.indexOf(cb.value) !== -1;
    });
  }

  function renderResults(calc) {
    var p2 = calc.prescriptions.twoMonths;
    var p3 = calc.prescriptions.threeMonths;

    function daysLabel(p) {
      if (p.daysRemaining < 0) return 'POSIBLEMENTE VENCIDO hace ' + Math.abs(p.daysRemaining) + ' día(s)';
      if (p.daysRemaining === 0) return 'VENCE HOY';
      return 'Faltan aprox. ' + p.daysRemaining + ' día(s)';
    }

    var conceptsHtml = calc.items.map(function (item) {
      var tagClass = item.status === 'exigible' ? 'tag-exigible' : (item.status === 'condicional' ? 'tag-condicional' : 'tag-no-aplica');
      var tagText = item.status === 'exigible' ? 'Exigible' : (item.status === 'condicional' ? 'Condicional' : 'No aplica');
      return (
        '<div class="concept-item">' +
          '<div class="concept-top">' +
            '<div class="concept-title">' + escapeHtml(item.label) + '</div>' +
            '<div class="concept-amount">' + escapeHtml(formatRD(item.amount)) + '</div>' +
          '</div>' +
          '<div class="concept-meta"><span class="' + tagClass + '">' + tagText + '</span>' +
            (item.days != null ? '<span>&bull; ' + item.days + ' días</span>' : '') +
          '</div>' +
          '<p class="concept-rule">' + escapeHtml(item.rule) + '</p>' +
        '</div>'
      );
    }).join('');

    var conditionalCard = calc.totals.condicional > 0
      ? '<div class="stat-card conditional"><div class="stat-label">Escenario condicional (NO sumado al firme)</div>' +
          '<div class="stat-value">' + escapeHtml(formatRD(calc.totals.condicional)) + '</div>' +
          '<div style="font-size:13px;color:var(--warn-text);">Total combinado si procede: <strong>' + escapeHtml(formatRD(calc.totals.con_condicional)) + '</strong></div></div>'
      : '<div class="stat-card"><div class="stat-label">Salario diario (÷ 23.83)</div>' +
          '<div class="stat-value">' + escapeHtml(formatRD(calc.salary.salario_diario)) + '</div>' +
          '<div style="font-size:13px;color:var(--muted);">Base mensual: ' + escapeHtml(formatRD(calc.salary.salario_base_mensual)) + '</div></div>';

    var art86Html = calc.art86.applicable
      ? '<div class="alert-box alert-warn"><strong>Plazo de 10 días y Artículo 86:</strong> ' +
          'El empleador debió pagar preaviso y cesantía a más tardar el <strong>' + escapeHtml(calc.art86.payment_deadline_10d_es) + '</strong>. ' +
          (calc.art86.dias_retraso > 0
            ? 'Estimado por ' + calc.art86.dias_retraso + ' día(s) de retraso: <strong>' + escapeHtml(formatRD(calc.art86.monto_estimado)) + '</strong>.'
            : 'Cada día de retardo adicional puede generar 1 día de salario (' + escapeHtml(formatRD(calc.salary.salario_diario)) + ').') +
        '</div>'
      : '';

    $('resultsContainer').innerHTML =
      '<div class="alert-box alert-danger">' +
        '<strong>ALERTA DE PLAZOS DE PRESCRIPCIÓN:</strong><br/>' +
        '&bull; <strong>2 meses</strong> (despido, dimisión, desahucio y cesantía): límite estimado <strong>' + escapeHtml(p2.dateEs) + '</strong> — <em>' + escapeHtml(daysLabel(p2)) + '</em>.<br/>' +
        '&bull; <strong>3 meses</strong> (otras acciones laborales): límite estimado <strong>' + escapeHtml(p3.dateEs) + '</strong> — <em>' + escapeHtml(daysLabel(p3)) + '</em>.' +
      '</div>' +
      '<div class="grid-3" style="margin-bottom:14px;">' +
        '<div class="stat-card highlight"><div class="stat-label">Total firme / exigible</div>' +
          '<div class="stat-value">' + escapeHtml(formatRD(calc.totals.exigible)) + '</div>' +
          '<div style="font-size:13px;color:var(--muted);">Derechos firmes según tus datos</div></div>' +
        conditionalCard +
        '<div class="stat-card"><div class="stat-label">Antigüedad calculada</div>' +
          '<div class="stat-value" style="font-size:19px;">' + escapeHtml(calc.tenure_text) + '</div>' +
          '<div style="font-size:13px;color:var(--muted);">' + escapeHtml(calc.termination_label) + '</div></div>' +
      '</div>' +
      art86Html +
      '<div class="concept-list">' + conceptsHtml + '</div>';
  }

  function renderDocuments(docs) {
    var keys = Object.keys(docs);
    if (keys.indexOf(state.activeDocKey) === -1) state.activeDocKey = keys[0];

    var tabs = $('docTabs');
    tabs.innerHTML = keys.map(function (k) {
      return '<button type="button" class="doc-tab ' + (k === state.activeDocKey ? 'active' : '') + '" data-doc-key="' + escapeHtml(k) + '">' + escapeHtml(docs[k].title) + '</button>';
    }).join('');

    tabs.querySelectorAll('.doc-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeDocKey = this.dataset.docKey;
        renderDocuments(docs);
      });
    });

    $('docPreview').textContent = docs[state.activeDocKey].txt;
  }

  function renderSavedCases() {
    var container = $('savedCasesList');
    var cases = storage.readAll();
    if (!cases.length) {
      container.innerHTML = '<p class="muted-text" style="margin:0;">Aún no tienes casos guardados en este dispositivo.</p>';
      return;
    }

    container.innerHTML = cases.map(function (c) {
      return (
        '<div class="case-row">' +
          '<div><strong>' + escapeHtml(c.title) + '</strong><br/><span style="font-size:13px;color:var(--muted);">Guardado: ' + escapeHtml(c.updated_at) + '</span></div>' +
          '<div class="case-row-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" data-load-case="' + escapeHtml(c.id) + '">Abrir</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-delete-case="' + escapeHtml(c.id) + '" data-case-title="' + escapeHtml(c.title) + '">Eliminar</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    container.querySelectorAll('[data-load-case]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rec = storage.getById(this.dataset.loadCase);
        if (!rec) return;
        state.currentCaseId = rec.id;
        populateFormData(rec.data);
        setStep(1);
        $('herramienta').scrollIntoView({ behavior: 'smooth' });
        showToast('Caso cargado.', 'success');
      });
    });

    container.querySelectorAll('[data-delete-case]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = this.dataset.deleteCase;
        var title = this.dataset.caseTitle;
        openConfirm('Eliminar caso', '¿Deseas eliminar "' + title + '" de este dispositivo?', function () {
          storage.remove(id);
          if (state.currentCaseId === id) state.currentCaseId = null;
          renderSavedCases();
          showToast('Caso eliminado.', 'success');
        });
      });
    });
  }

  function renderProcedures() {
    var grid = $('proceduresGrid');
    grid.innerHTML = Object.keys(PROCEDURES).map(function (k) {
      var p = PROCEDURES[k];
      var isActive = p.status === 'active';
      return (
        '<div class="proc-card ' + (isActive ? 'active' : 'disabled') + '">' +
          '<div>' +
            '<span class="badge ' + (isActive ? 'badge-active' : 'badge-soon') + '">' + escapeHtml(p.badge) + '</span>' +
            '<h3 style="margin:10px 0 4px 0;color:var(--primary);">' + escapeHtml(p.name) + '</h3>' +
            '<p style="margin:0 0 8px 0;font-size:13.5px;color:var(--muted);">' + escapeHtml(p.jurisdiction) + ' · ' + escapeHtml(p.legalBasis) + '</p>' +
            '<p style="margin:0;font-size:15px;">' + escapeHtml(p.summary) + '</p>' +
          '</div>' +
          '<div>' +
            (isActive
              ? '<button type="button" class="btn btn-accent btn-block" data-open-wizard="1">Usar calculadora ahora &rarr;</button>'
              : '<button type="button" class="btn btn-outline btn-block" disabled>Próximamente</button>') +
          '</div>' +
        '</div>'
      );
    }).join('');

    grid.querySelectorAll('[data-open-wizard]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setStep(1);
        $('herramienta').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function runCalculationAndGo(targetStep) {
    var proc = PROCEDURES[state.activeProcedureId];
    var data = collectFormData();
    var check = proc.validate(data);
    if (!check.valid) {
      showValidationErrors(check.errors);
      showToast('Revisa los campos obligatorios.', 'error');
      return;
    }
    try {
      var calc = proc.calculate(data);
      var docs = proc.generateDocuments(data, calc);
      state.lastCalculation = calc;
      state.lastDocuments = docs;
      renderResults(calc);
      renderDocuments(docs);
      setStep(targetStep);
    } catch (err) {
      showValidationErrors(err.details || [err.message]);
      showToast('Error al calcular. Revisa los datos.', 'error');
    }
  }

  function loadSample() {
    var proc = PROCEDURES[state.activeProcedureId];
    state.currentCaseId = null;
    populateFormData(proc.sample());
    runCalculationAndGo(4);
    $('herramienta').scrollIntoView({ behavior: 'smooth' });
    showToast('Ejemplo cargado y calculado.', 'success');
  }

  function saveCurrentCase() {
    var data = collectFormData();
    var title = data.case_name || (data.trabajador_nombre ? 'Caso: ' + data.trabajador_nombre : 'Caso laboral sin título');
    try {
      var saved = storage.save(state.activeProcedureId, title, data, state.currentCaseId);
      state.currentCaseId = saved.id;
      $('case_name').value = saved.title;
      renderSavedCases();
      showToast('Caso guardado en este dispositivo.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('Texto copiado al portapapeles.', 'success');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('Texto copiado al portapapeles.', 'success');
    } catch (e) {
      showToast('No se pudo copiar automáticamente; usa Descargar TXT.', 'error');
    }
    ta.remove();
  }

  // Enlace de eventos
  $('btnConfirmCancel').addEventListener('click', closeConfirm);
  $('btnConfirmOk').addEventListener('click', function () {
    var cb = state.confirmCallback;
    closeConfirm();
    if (typeof cb === 'function') cb();
  });

  $('navOpenTool').addEventListener('click', function () {
    setStep(state.currentStep || 1);
  });

  $('heroStartCalc').addEventListener('click', function () {
    setStep(1);
  });

  $('heroLoadSample').addEventListener('click', loadSample);
  $('btnLoadSampleTop').addEventListener('click', loadSample);
  $('btnSample').addEventListener('click', loadSample);

  $('btnGoHome').addEventListener('click', function () {
    setToolView('home');
    renderSavedCases();
  });

  $('btnBackHome1').addEventListener('click', function () {
    setToolView('home');
    renderSavedCases();
  });

  $('btnSaveCase').addEventListener('click', saveCurrentCase);
  $('btnSaveCaseEnd').addEventListener('click', saveCurrentCase);
  $('btnRefreshCases').addEventListener('click', function () {
    renderSavedCases();
    showToast('Lista actualizada.', 'success');
  });

  $('btnResetForm').addEventListener('click', function () {
    openConfirm('Limpiar formulario', '¿Deseas borrar los datos actuales del formulario?', function () {
      state.currentCaseId = null;
      state.lastCalculation = null;
      state.lastDocuments = null;
      populateFormData({});
      setStep(1);
      showToast('Formulario limpiado.', 'success');
    });
  });

  $('btnExportJson').addEventListener('click', function () {
    var data = collectFormData();
    var slug = (data.case_name || 'caso_laboral_rd').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    downloadFile(slug + '.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    showToast('Archivo JSON exportado.', 'success');
  });

  $('btnImportJsonTop').addEventListener('click', function () { $('jsonFileInput').click(); });
  $('jsonFileInput').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || '{}'));
        var caseData = parsed && parsed.data ? parsed.data : parsed;
        state.currentCaseId = null;
        populateFormData(caseData);
        setStep(1);
        $('herramienta').scrollIntoView({ behavior: 'smooth' });
        showToast('Caso importado correctamente.', 'success');
      } catch (e) {
        showToast('El archivo JSON no es válido.', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btnEstimateAnnual').addEventListener('click', function () {
    var endDt = parseIsoDate($('fecha_terminacion').value);
    var startDt = parseIsoDate($('fecha_ingreso').value);
    var baseSal = Number($('salario_mensual').value || 0) + Number($('comisiones_mensuales').value || 0);
    if (!endDt || baseSal <= 0) {
      showToast('Completa primero fechas y salario en el Paso 2.', 'error');
      return;
    }
    var yearStart = new Date(endDt.getFullYear(), 0, 1);
    var effectiveStart = (startDt && diffDays(yearStart, startDt) > 0) ? startDt : yearStart;
    var daysWorked = Math.max(0, diffDays(effectiveStart, endDt) + 1);
    var estimated = round2(baseSal * Math.min(12, daysWorked / 30.4375));
    $('salario_ordinario_anual').value = estimated;
    showToast('Salario anual estimado: ' + formatRD(estimated), 'success');
  });

  document.querySelectorAll('[data-next]').forEach(function (btn) {
    btn.addEventListener('click', function () { setStep(Number(this.dataset.next)); });
  });

  document.querySelectorAll('[data-prev]').forEach(function (btn) {
    btn.addEventListener('click', function () { setStep(Number(this.dataset.prev)); });
  });

  document.querySelectorAll('.step-pill').forEach(function (pill) {
    pill.addEventListener('click', function () {
      var target = Number(this.dataset.step);
      if (target >= 4) runCalculationAndGo(target);
      else setStep(target);
    });
  });

  $('btnCalculateStep').addEventListener('click', function () { runCalculationAndGo(4); });
  $('btnGoDocuments').addEventListener('click', function () {
    if (state.lastDocuments) setStep(5);
    else runCalculationAndGo(5);
  });

  $('btnPrintDoc').addEventListener('click', function () {
    if (!state.lastDocuments || !state.lastDocuments[state.activeDocKey]) {
      showToast('Calcula primero tu caso para imprimir o guardar PDF.', 'error');
      return;
    }
    $('printArea').innerHTML = state.lastDocuments[state.activeDocKey].printBodyHtml;
    window.print();
  });

  $('btnCopyDoc').addEventListener('click', function () {
    if (!state.lastDocuments || !state.lastDocuments[state.activeDocKey]) return;
    copyText(state.lastDocuments[state.activeDocKey].txt);
  });

  $('btnDownloadTxt').addEventListener('click', function () {
    if (!state.lastDocuments || !state.lastDocuments[state.activeDocKey]) return;
    var doc = state.lastDocuments[state.activeDocKey];
    downloadFile(doc.filename + '.txt', doc.txt, 'text/plain;charset=utf-8');
  });

  $('btnDownloadHtml').addEventListener('click', function () {
    if (!state.lastDocuments || !state.lastDocuments[state.activeDocKey]) return;
    var doc = state.lastDocuments[state.activeDocKey];
    downloadFile(doc.filename + '.html', doc.html, 'text/html;charset=utf-8');
  });

  // Inicialización
  renderProcedures();
  renderSavedCases();
})();