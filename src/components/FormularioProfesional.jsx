import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { CamposFormulario } from './CamposFormulario';
import { SelectorHorarios } from './SelectorHorarios';
import { MensajeAlerta } from './MensajeAlerta';

const AVISO_ABONO_ROJO =
  'VUELVA A ESTA PESTAÑA PARA CONFIRMAR LA CITA DESPUÉS DE REALIZAR EL ABONO; DE LO CONTRARIO NO SE REGISTRARÁ LA RESERVA';

export function FormularioProfesional() {
  const { slug } = useParams();
  const [loading, setLoading] = useState(true);
  const [profesional, setProfesional] = useState(null);
  const [horariosDisponibles, setHorariosDisponibles] = useState([]);
  const [slotSeleccionado, setSlotSeleccionado] = useState('');

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [servicioSeleccionado, setServicioSeleccionado] = useState('');
  const [modalidadSeleccionada, setModalidadSeleccionada] = useState('');
  const [comunaSeleccionada, setComunaSeleccionada] = useState('');
  const [direccionCliente, setDireccionCliente] = useState('');

  const [pasoPago, setPasoPago] = useState(false);
  const [pagoIniciado, setPagoIniciado] = useState(false);
  const [reservaExitosa, setReservaExitosa] = useState(false);
  const [mensajeAlerta, setMensajeAlerta] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function cargarDatosProfesional() {
      setLoading(true);
      const { data: profData, error: profError } = await supabase
        .rpc('get_public_professional', { p_form_id: slug.toLowerCase() });

      if (profError || !profData || profData.length === 0) {
        setProfesional(null);
        setLoading(false);
        return;
      }

      const prof = profData[0];

      const { data: profileRow, error: profileError } = await supabase
        .from('profiles')
        .select('min_booking_hours')
        .eq('id', prof.id)
        .maybeSingle();

      const minBookingHours =
        !profileError &&
        profileRow &&
        profileRow.min_booking_hours !== null &&
        profileRow.min_booking_hours !== undefined
          ? Number(profileRow.min_booking_hours)
          : Number(prof.min_booking_hours ?? 0);

      const profesionalConMargen = {
        ...prof,
        min_booking_hours: Math.max(0, minBookingHours),
      };

      setProfesional(profesionalConMargen);

      const mods = prof.modalidades || { presencial: true, domicilio: false };
      if (mods.presencial) setModalidadSeleccionada('presencial');
      else if (mods.domicilio) setModalidadSeleccionada('domicilio');

      const servs = Array.isArray(prof.servicios) ? prof.servicios : [];
      if (servs.length > 0) setServicioSeleccionado(servs[0].nombre);

      const { data: slotInfo, error: slotError } = await supabase
        .rpc('get_public_availability', { p_professional_id: prof.id });

      if (!slotError && slotInfo) {
        const availabilityData = slotInfo.availability || [];
        const apptsData = (slotInfo.appointments || []).filter(
          (app) => app.status !== 'cancelled' && app.status !== 'cancelado'
        );
        const slotsGenerados = [];
        const ahora = new Date();
        const horasMargen = Math.max(0, Number(profesionalConMargen.min_booking_hours ?? 0));
        const tiempoMinimoPermitido = new Date(ahora.getTime() + horasMargen * 60 * 60 * 1000);
        const DIAS_A_MOSTRAR = 30;

        for (let i = 0; i < DIAS_A_MOSTRAR; i++) {
          const fechaObj = new Date();
          fechaObj.setDate(ahora.getDate() + i);
          const dayOfWeek = fechaObj.getDay();
          const yearNum = fechaObj.getFullYear();
          const monthNum = fechaObj.getMonth() + 1;
          const dayNum = fechaObj.getDate();
          const yearStr = String(yearNum);
          const monthStr = String(monthNum).padStart(2, '0');
          const dayStr = String(dayNum).padStart(2, '0');
          const fechaFormatoSql = `${yearStr}-${monthStr}-${dayStr}`;

          const matchingAvailabilities = availabilityData.filter((a) => {
            if (a.day_of_week !== dayOfWeek) return false;
            if (a.is_permanent_schedule) return true;
            if (a.valid_from && fechaFormatoSql < a.valid_from) return false;
            if (a.valid_until && fechaFormatoSql > a.valid_until) return false;
            return true;
          });

          matchingAvailabilities.forEach((rule) => {
            const [sh, sm] = rule.start_time.split(':').map(Number);
            const [eh, em] = rule.end_time.split(':').map(Number);
            const slotDuration = rule.slot_duration_minutes || 30;
            const intervalMinutes = rule.interval_minutes || 0;
            const totalStep = slotDuration + intervalMinutes;

            let currentMinutes = sh * 60 + sm;
            const endMinutes = eh * 60 + em;

            while (currentMinutes + slotDuration <= endMinutes) {
              const hNum = Math.floor(currentMinutes / 60);
              const mNum = currentMinutes % 60;
              const h = String(hNum).padStart(2, '0');
              const m = String(mNum).padStart(2, '0');
              const timeStr = `${h}:${m}:00`;
              const timeShort = `${h}:${m}`;
              const slotDateTimeStr = `${fechaFormatoSql}T${timeShort}`;

              const slotDateObj = new Date(yearNum, monthNum - 1, dayNum, hNum, mNum, 0, 0);
              const esMuyPronto = slotDateObj.getTime() < tiempoMinimoPermitido.getTime();

              const estaOcupadoEnDb = apptsData.some((app) => {
                if (!app.start_time) return false;
                const appDateObj = new Date(app.start_time);
                return (
                  `${appDateObj.getFullYear()}-${String(appDateObj.getMonth() + 1).padStart(2, '0')}-${String(
                    appDateObj.getDate()
                  ).padStart(2, '0')}T${String(appDateObj.getHours()).padStart(2, '0')}:${String(
                    appDateObj.getMinutes()
                  ).padStart(2, '0')}` === slotDateTimeStr
                );
              });

              if (!esMuyPronto && !estaOcupadoEnDb) {
                slotsGenerados.push({
                  slot_date: fechaFormatoSql,
                  start_time: timeStr,
                  is_booked: false,
                });
              }

              currentMinutes += totalStep;
            }
          });
        }
        setHorariosDisponibles(slotsGenerados);
      }
      setLoading(false);
    }

    if (slug) cargarDatosProfesional();
  }, [slug]);

  const handleContinuar = async (e) => {
    e.preventDefault();
    if (!slotSeleccionado) {
      setMensajeAlerta('Por favor selecciona un horario disponible.');
      return;
    }
    if (!nombre.trim() || !email.trim() || !telefono.trim()) {
      setMensajeAlerta('Por favor completa todos tus datos de contacto.');
      return;
    }
    if (!servicioSeleccionado) {
      setMensajeAlerta('Por favor selecciona un servicio.');
      return;
    }
    if (modalidadSeleccionada === 'domicilio') {
      const comunasCobertura = Array.isArray(profesional.comunas_cobertura) ? profesional.comunas_cobertura : [];
      if (comunasCobertura.length > 0 && !comunaSeleccionada) {
        setMensajeAlerta('Por favor selecciona la comuna para tu atención a domicilio.');
        return;
      }
      if (!direccionCliente.trim()) {
        setMensajeAlerta('Por favor ingresa tu dirección exacta para la atención a domicilio.');
        return;
      }
    }

    setMensajeAlerta('');
    if (profesional.requiere_abono && profesional.mp_payment_link) {
      setPasoPago(true);
      setPagoIniciado(false);
    } else {
      const exito = await ejecutarReserva();
      if (exito) setReservaExitosa(true);
    }
  };

  const ejecutarReserva = async () => {
    setSubmitting(true);
    setMensajeAlerta('');
    try {
      const [slotDate, startTime] = slotSeleccionado.split('|');
      const startDateTimeIso = `${slotDate}T${startTime}`;
      const startDateObj = new Date(startDateTimeIso);
      const endDateObj = new Date(startDateObj.getTime() + 30 * 60000);

      const notasPaciente = `Paciente: ${nombre.trim()} | Tel: ${telefono.trim()} | Email: ${email.trim()}`;

      const { error: insertError } = await supabase
        .from('appointments')
        .insert([
          {
            professional_id: profesional.id,
            start_time: startDateObj.toISOString(),
            end_time: endDateObj.toISOString(),
            modalidad: modalidadSeleccionada,
            comuna: modalidadSeleccionada === 'domicilio' ? comunaSeleccionada : null,
            direccion: modalidadSeleccionada === 'domicilio' ? direccionCliente.trim() : null,
            servicio: servicioSeleccionado,
            notas: notasPaciente,
            status: 'pending',
          },
        ]);

      if (insertError) throw insertError;
      setSubmitting(false);
      return true;
    } catch (error) {
      console.error('Error al agendar:', error);
      setMensajeAlerta('Hubo un error al registrar la cita. Inténtalo de nuevo.');
      setSubmitting(false);
      return false;
    }
  };

  const handlePagarMercadoPago = () => {
    setPagoIniciado(true);
    window.open(profesional.mp_payment_link, '_blank');
  };

  const handleAvisarWhatsApp = async () => {
    setSubmitting(true);
    const exito = await ejecutarReserva();
    if (!exito) return;

    setReservaExitosa(true);
    const [slotDate, startTime] = slotSeleccionado.split('|');
    const [h, m] = startTime.split(':');
    const horaLegible = `${h}:${m}`;
    const telefonoRaw = profesional.phone || '56949819428';
    const telefonoClinica = String(telefonoRaw).replace(/\D/g, '');

    const textoMensaje = encodeURIComponent(
      `Hola ${profesional.full_name || 'Clínica'}, acabo de realizar la reserva (estado: pendiente) para mi cita de ${servicioSeleccionado} (${modalidadSeleccionada}${
        modalidadSeleccionada === 'domicilio' ? ` en ${comunaSeleccionada}, ${direccionCliente}` : ''
      }) agendada el día ${slotDate} a las ${horaLegible}. Mi nombre es ${nombre}.`
    );

    window.open(`https://wa.me/${telefonoClinica}?text=${textoMensaje}`, '_blank');
  };

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
          background: '#e9eef5',
          color: '#334155',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '16px',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              border: '3px solid #0284c7',
              borderTopColor: 'transparent',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto 12px',
            }}
          />
          <p style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>Cargando agenda clínica...</p>
        </div>
      </div>
    );
  }

  if (!profesional) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
          background: '#e9eef5',
          padding: '16px',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            padding: '32px 22px',
            background: '#ffffff',
            borderRadius: '18px',
            border: '1px solid #cbd5e1',
            boxShadow: '0 14px 30px -12px rgba(15, 23, 42, 0.12)',
            maxWidth: '420px',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <h3 style={{ color: '#0f172a', margin: '0 0 8px', fontSize: '18px', fontWeight: '700' }}>
            Profesional no encontrado
          </h3>
          <p style={{ fontSize: '14px', color: '#64748b', lineHeight: '1.5', margin: 0 }}>
            Verifica el enlace proporcionado e inténtalo nuevamente.
          </p>
        </div>
      </div>
    );
  }

  const serviciosList = Array.isArray(profesional.servicios) ? profesional.servicios : [];
  const modalidades = profesional.modalidades || { presencial: true, domicilio: false };
  const comunasCobertura = Array.isArray(profesional.comunas_cobertura) ? profesional.comunas_cobertura : [];
  const instruccionesList = Array.isArray(profesional.mensaje_bienvenida) ? profesional.mensaje_bienvenida : [];
  const servicioActual = serviciosList.find((s) => s.nombre === servicioSeleccionado);

  const [, startTime] = slotSeleccionado ? slotSeleccionado.split('|') : ['', ''];
  const horaLegible = startTime ? startTime.slice(0, 5) : '';
  const [slotDate] = slotSeleccionado ? slotSeleccionado.split('|') : ['', ''];

  const bloqueStyle = {
    background: '#f8fafc',
    padding: '18px 16px',
    borderRadius: '16px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 8px -4px rgba(15, 23, 42, 0.05)',
    boxSizing: 'border-box',
  };

  const renderEncabezadoPaso = (numero, titulo, subtitulo) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
      <span
        style={{
          width: '24px',
          height: '24px',
          borderRadius: '7px',
          background: '#0f172a',
          color: '#38bdf8',
          fontSize: '11px',
          fontWeight: '700',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {numero}
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a', lineHeight: '1.2' }}>{titulo}</div>
        {subtitulo && <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>{subtitulo}</div>}
      </div>
    </div>
  );

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #dde5f0 0%, #eef2f7 55%, #e6ecf5 100%)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: '16px 12px 36px',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '640px',
          background: '#ffffff',
          borderRadius: '24px',
          boxShadow: '0 24px 50px -18px rgba(15, 23, 42, 0.18), 0 4px 12px -4px rgba(15, 23, 42, 0.05)',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          boxSizing: 'border-box',
        }}
      >
        {/* Cabecera elaborada con foto de perfil destacada */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0b192c 0%, #132c47 55%, #0c4a6e 100%)',
            padding: '28px 20px 20px',
            color: '#ffffff',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '12px',
            }}
          >
            <div
              style={{
                width: '96px',
                height: '96px',
                borderRadius: '50%',
                padding: '3px',
                background: 'linear-gradient(135deg, #38bdf8 0%, #ffffff 100%)',
                boxShadow: '0 12px 24px rgba(0, 0, 0, 0.35)',
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: '50%',
                  overflow: 'hidden',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {profesional.avatar_url ? (
                  <img
                    src={profesional.avatar_url}
                    alt={`Foto de ${profesional.full_name || 'profesional'}`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ fontSize: '32px', fontWeight: '700', color: '#0369a1' }}>
                    {(profesional.full_name || 'P')[0]?.toUpperCase()}
                  </span>
                )}
              </div>
            </div>

            <div style={{ width: '100%', boxSizing: 'border-box' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '4px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(125, 211, 252, 0.3)',
                  color: '#bae6fd',
                  fontSize: '11px',
                  fontWeight: '700',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  marginBottom: '8px',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {profesional.clinic_name || 'Consulta Podológica'}
              </div>

              <h1
                style={{
                  fontSize: '22px',
                  fontWeight: '700',
                  margin: '0 0 4px',
                  letterSpacing: '-0.02em',
                  lineHeight: '1.2',
                  wordBreak: 'break-word',
                }}
              >
                {reservaExitosa
                  ? 'Cita registrada como pendiente'
                  : pasoPago
                    ? 'Confirmación de abono'
                    : 'Reserva de atención clínica'}
              </h1>

              <p style={{ fontSize: '13px', color: '#cbd5e1', margin: 0, wordBreak: 'break-word' }}>
                Profesional a cargo:{' '}
                <strong style={{ color: '#ffffff', fontWeight: '600' }}>{profesional.full_name || slug}</strong>
              </p>
            </div>
          </div>

          {/* Barra inferior sobria de contexto */}
          <div
            style={{
              marginTop: '18px',
              paddingTop: '12px',
              borderTop: '1px solid rgba(255, 255, 255, 0.14)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: '#cbd5e1',
            }}
          >
            <span>
              Modalidades:{' '}
              <strong style={{ color: '#f8fafc' }}>
                {[modalidades.presencial && 'Presencial', modalidades.domicilio && 'A domicilio']
                  .filter(Boolean)
                  .join(' · ') || 'Presencial'}
              </strong>
            </span>
            {servicioActual && !reservaExitosa && !pasoPago && (
              <span>
                Valor referencial:{' '}
                <strong style={{ color: '#7dd3fc' }}>
                  ${Number(servicioActual.precio || 0).toLocaleString('es-CL')} CLP
                </strong>
              </span>
            )}
          </div>
        </div>

        <div style={{ padding: '20px 16px', boxSizing: 'border-box' }}>
          <MensajeAlerta mensaje={mensajeAlerta} />

          {reservaExitosa ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                  border: '1px solid #86efac',
                  borderRadius: '16px',
                  padding: '20px 16px',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    background: '#166534',
                    color: '#ffffff',
                    fontSize: '10px',
                    fontWeight: '700',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    marginBottom: '8px',
                  }}
                >
                  Comprobante de solicitud
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: '18px', color: '#14532d', fontWeight: '700' }}>
                  Reserva registrada como pendiente
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#166534', lineHeight: '1.45' }}>
                  Tus datos han sido guardados. Revisa el resumen de tu atención a continuación:
                </p>
              </div>

              <div style={{ ...bloqueStyle, display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: '700',
                    color: '#0f172a',
                    borderBottom: '1px solid #e2e8f0',
                    paddingBottom: '10px',
                  }}
                >
                  Resumen de la cita agendada
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px', fontSize: '13px' }}>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                      PACIENTE
                    </span>
                    <strong style={{ color: '#0f172a', wordBreak: 'break-word' }}>{nombre}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                      TELÉFONO
                    </span>
                    <strong style={{ color: '#0f172a', wordBreak: 'break-word' }}>{telefono}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                      FECHA Y HORA
                    </span>
                    <strong style={{ color: '#0369a1' }}>
                      {slotDate} · {horaLegible} hrs
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                      SERVICIO
                    </span>
                    <strong style={{ color: '#0f172a', wordBreak: 'break-word' }}>{servicioSeleccionado}</strong>
                  </div>
                </div>

                <div style={{ fontSize: '13px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                    MODALIDAD Y UBICACIÓN
                  </span>
                  <strong style={{ color: '#0f172a', wordBreak: 'break-word' }}>
                    {modalidadSeleccionada === 'presencial'
                      ? `Presencial — ${profesional.direccion_consulta || 'En consulta'}`
                      : `A domicilio — ${comunaSeleccionada}, ${direccionCliente}`}
                  </strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px' }}>
                  <span style={{ color: '#64748b', fontSize: '11px', fontWeight: '700' }}>ESTADO ACTUAL</span>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: '#fef3c7',
                      border: '1px solid #fcd34d',
                      color: '#92400e',
                      fontSize: '11px',
                      fontWeight: '700',
                      letterSpacing: '0.05em',
                    }}
                  >
                    PENDIENTE
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0f172a 0%, #0369a1 100%)',
                  color: '#ffffff',
                  fontWeight: '700',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '14px',
                  boxShadow: '0 8px 18px -6px rgba(15, 23, 42, 0.35)',
                  boxSizing: 'border-box',
                }}
              >
                Volver al inicio
              </button>
            </div>
          ) : !pasoPago ? (
            <form onSubmit={handleContinuar} style={{ display: 'flex', flexDirection: 'column', gap: '16px', boxSizing: 'border-box' }}>
              {serviciosList.length > 0 && (
                <div style={bloqueStyle}>
                  {renderEncabezadoPaso('01', 'Servicio clínico', 'Elige la prestación que deseas agendar')}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
                    {serviciosList.map((s, idx) => {
                      const isSelected = servicioSeleccionado === s.nombre;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setServicioSeleccionado(s.nombre)}
                          style={{
                            padding: '13px 14px',
                            borderRadius: '12px',
                            border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                            background: isSelected ? '#ffffff' : '#ffffff',
                            boxShadow: isSelected
                              ? '0 8px 18px -8px rgba(2, 132, 199, 0.35)'
                              : '0 1px 2px rgba(15, 23, 42, 0.04)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            boxSizing: 'border-box',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                fontSize: '13px',
                                fontWeight: '700',
                                color: isSelected ? '#0369a1' : '#0f172a',
                                lineHeight: '1.3',
                              }}
                            >
                              {s.nombre}
                            </span>
                            <span
                              style={{
                                width: '10px',
                                height: '10px',
                                borderRadius: '50%',
                                background: isSelected ? '#0284c7' : '#cbd5e1',
                                flexShrink: 0,
                              }}
                            />
                          </div>
                          <span style={{ fontSize: '13px', fontWeight: '700', color: '#0284c7' }}>
                            ${Number(s.precio || 0).toLocaleString('es-CL')} CLP
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={bloqueStyle}>
                {renderEncabezadoPaso('02', 'Modalidad de atención', 'Selecciona dónde se realizará la sesión')}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '10px' }}>
                  {modalidades.presencial && (
                    <button
                      type="button"
                      onClick={() => setModalidadSeleccionada('presencial')}
                      style={{
                        padding: '13px 14px',
                        borderRadius: '12px',
                        border: modalidadSeleccionada === 'presencial' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: modalidadSeleccionada === 'presencial' ? '#f0f9ff' : '#ffffff',
                        boxShadow: modalidadSeleccionada === 'presencial'
                          ? '0 6px 14px -6px rgba(2, 132, 199, 0.28)'
                          : 'none',
                        cursor: 'pointer',
                        textAlign: 'center',
                        fontWeight: '700',
                        fontSize: '13px',
                        color: modalidadSeleccionada === 'presencial' ? '#0369a1' : '#334155',
                        boxSizing: 'border-box',
                      }}
                    >
                      Atención presencial
                    </button>
                  )}
                  {modalidades.domicilio && (
                    <button
                      type="button"
                      onClick={() => setModalidadSeleccionada('domicilio')}
                      style={{
                        padding: '13px 14px',
                        borderRadius: '12px',
                        border: modalidadSeleccionada === 'domicilio' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: modalidadSeleccionada === 'domicilio' ? '#f0f9ff' : '#ffffff',
                        boxShadow: modalidadSeleccionada === 'domicilio'
                          ? '0 6px 14px -6px rgba(2, 132, 199, 0.28)'
                          : 'none',
                        cursor: 'pointer',
                        textAlign: 'center',
                        fontWeight: '700',
                        fontSize: '13px',
                        color: modalidadSeleccionada === 'domicilio' ? '#0369a1' : '#334155',
                        boxSizing: 'border-box',
                      }}
                    >
                      Atención a domicilio
                    </button>
                  )}
                </div>

                {modalidadSeleccionada === 'presencial' && profesional.direccion_consulta && (
                  <div
                    style={{
                      marginTop: '14px',
                      paddingTop: '14px',
                      borderTop: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <p style={{ fontSize: '13px', color: '#0f172a', margin: 0, fontWeight: '600', wordBreak: 'break-word' }}>
                      Dirección de consulta:{' '}
                      <span style={{ fontWeight: '400', color: '#334155' }}>{profesional.direccion_consulta}</span>
                    </p>
                    <div
                      style={{
                        width: '100%',
                        height: '160px',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        border: '1px solid #cbd5e1',
                      }}
                    >
                      <iframe
                        title="Mapa de ubicación"
                        width="100%"
                        height="100%"
                        frameBorder="0"
                        style={{ border: 0 }}
                        src={`https://maps.google.com/maps?q=${encodeURIComponent(profesional.direccion_consulta)}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                        allowFullScreen
                      />
                    </div>
                  </div>
                )}

                {modalidadSeleccionada === 'domicilio' && (
                  <div
                    style={{
                      marginTop: '14px',
                      paddingTop: '14px',
                      borderTop: '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {comunasCobertura.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <label style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>Comuna</label>
                        <select
                          value={comunaSeleccionada}
                          onChange={(e) => setComunaSeleccionada(e.target.value)}
                          required
                          style={{
                            width: '100%',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: '14px',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        >
                          <option value="">Selecciona tu comuna</option>
                          {comunasCobertura.map((comuna, idx) => (
                            <option key={idx} value={comuna}>
                              {comuna}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>
                        Dirección exacta (calle, número, depto)
                      </label>
                      <input
                        type="text"
                        value={direccionCliente}
                        onChange={(e) => setDireccionCliente(e.target.value)}
                        placeholder="Ej. Av. Vicuña Mackenna 4320"
                        required
                        style={{
                          width: '100%',
                          padding: '12px 14px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          fontSize: '14px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div style={bloqueStyle}>
                {renderEncabezadoPaso('03', 'Datos del paciente', 'Necesarios para coordinar y confirmar tu hora')}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <CamposFormulario
                    label="Nombre completo"
                    type="text"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. María González"
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                    <CamposFormulario
                      label="Correo electrónico"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="correo@ejemplo.com"
                    />
                    <CamposFormulario
                      label="Teléfono"
                      type="tel"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="+569..."
                    />
                  </div>
                </div>
              </div>

              <div style={bloqueStyle}>
                {renderEncabezadoPaso('04', 'Fecha y hora', 'Bloques disponibles según agenda profesional')}
                <SelectorHorarios
                  slotSeleccionado={slotSeleccionado}
                  onChange={setSlotSeleccionado}
                  horariosDisponibles={horariosDisponibles}
                />
              </div>

              {instruccionesList.length > 0 && (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderLeft: '4px solid #0f172a',
                    borderRadius: '14px',
                    padding: '15px 16px',
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a', marginBottom: '8px' }}>
                    Indicaciones previas a la consulta
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {instruccionesList.map((inst, idx) => (
                      <li key={idx} style={{ fontSize: '13px', color: '#334155', lineHeight: '1.45', wordBreak: 'break-word' }}>
                        {inst}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #0f172a 0%, #0369a1 100%)',
                  color: '#ffffff',
                  fontWeight: '700',
                  border: 'none',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                  fontSize: '15px',
                  letterSpacing: '0.01em',
                  boxShadow: '0 12px 24px -8px rgba(3, 105, 161, 0.45)',
                  boxSizing: 'border-box',
                }}
              >
                {submitting
                  ? 'Procesando...'
                  : profesional.requiere_abono && profesional.mp_payment_link
                    ? 'Continuar al pago de abono'
                    : 'Confirmar cita'}
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  background: 'linear-gradient(135deg, #f8fafc 0%, #f0f9ff 100%)',
                  border: '1px solid #bae6fd',
                  borderRadius: '16px',
                  padding: '20px 16px',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    color: '#0369a1',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    marginBottom: '6px',
                  }}
                >
                  Abono requerido para reserva
                </div>
                <div style={{ fontSize: '30px', fontWeight: '800', color: '#0f172a', margin: '2px 0' }}>
                  ${Number(profesional.monto_abono || 0).toLocaleString('es-CL')} CLP
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#475569' }}>
                  Este monto se abona al total del valor de la atención.
                </p>
              </div>

              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fca5a5',
                  borderRadius: '12px',
                  padding: '13px 14px',
                  textAlign: 'center',
                }}
              >
                <p
                  style={{
                    margin: 0,
                    color: '#b91c1c',
                    fontSize: '12px',
                    fontWeight: '700',
                    lineHeight: '1.4',
                  }}
                >
                  {AVISO_ABONO_ROJO}
                </p>
              </div>

              <div style={{ ...bloqueStyle, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a' }}>Pasos para finalizar</div>
                <ol
                  style={{
                    margin: 0,
                    paddingLeft: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    fontSize: '13px',
                    color: '#334155',
                    lineHeight: '1.45',
                  }}
                >
                  <li>
                    Presiona <strong style={{ color: '#0369a1' }}>Pagar abono en Mercado Pago</strong> para abrir la pasarela en otra pestaña.
                  </li>
                  <li>Completa el pago con el medio de pago disponible.</li>
                  <li>
                    Regresa a esta pestaña y selecciona <strong style={{ color: '#15803d' }}>Enviar comprobante por WhatsApp</strong> para registrar la cita.
                  </li>
                </ol>
              </div>

              <button
                type="button"
                onClick={handlePagarMercadoPago}
                style={{
                  width: '100%',
                  padding: '15px 16px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #0369a1 0%, #0284c7 100%)',
                  color: '#ffffff',
                  fontWeight: '700',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '14px',
                  boxShadow: '0 8px 18px -6px rgba(2, 132, 199, 0.4)',
                  boxSizing: 'border-box',
                }}
              >
                Pagar abono en Mercado Pago
              </button>

              {pagoIniciado && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    background: '#f8fafc',
                    border: '1px solid #86efac',
                    padding: '16px',
                    borderRadius: '14px',
                    boxSizing: 'border-box',
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      color: '#b91c1c',
                      fontSize: '11px',
                      fontWeight: '700',
                      textAlign: 'center',
                      lineHeight: '1.4',
                    }}
                  >
                    {AVISO_ABONO_ROJO}
                  </p>

                  <div style={{ textAlign: 'center' }}>
                    <p style={{ fontSize: '13px', color: '#0f172a', fontWeight: '700', margin: '0 0 4px' }}>
                      ¿Ya completaste el pago?
                    </p>
                    <p style={{ fontSize: '12px', color: '#475569', margin: 0 }}>
                      Registra tu cita como pendiente y notifica por WhatsApp.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAvisarWhatsApp}
                    disabled={submitting}
                    style={{
                      width: '100%',
                      padding: '14px 16px',
                      borderRadius: '12px',
                      background: '#15803d',
                      color: '#ffffff',
                      fontWeight: '700',
                      border: 'none',
                      cursor: submitting ? 'not-allowed' : 'pointer',
                      opacity: submitting ? 0.7 : 1,
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  >
                    {submitting ? 'Registrando cita...' : 'Ya pagué, enviar comprobante por WhatsApp'}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setPasoPago(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#475569',
                  fontSize: '13px',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontWeight: '600',
                  alignSelf: 'center',
                  padding: '6px',
                }}
              >
                Volver a la selección de horarios
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}