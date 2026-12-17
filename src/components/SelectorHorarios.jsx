import { useState, useEffect } from 'react';

export function SelectorHorarios({ slotSeleccionado, onChange, horariosDisponibles }) {
  const ahora = new Date();
  const [jornada, setJornada] = useState('todos');

  const horariosValidos = horariosDisponibles.filter((slot) => {
    if (slot.is_booked) return false;
    const [year, month, day] = slot.slot_date.split('-').map(Number);
    const [hours, minutes] = slot.start_time.split(':').map(Number);
    const fechaSlot = new Date(year, month - 1, day, hours, minutes);
    return fechaSlot > ahora;
  });

  const slotsPorFecha = horariosValidos.reduce((acc, slot) => {
    if (!acc[slot.slot_date]) {
      acc[slot.slot_date] = [];
    }
    acc[slot.slot_date].push(slot);
    return acc;
  }, {});

  const fechas = Object.keys(slotsPorFecha);
  const [fechaSeleccionada, setFechaSeleccionada] = useState(fechas[0] || '');

  useEffect(() => {
    if (!fechas.includes(fechaSeleccionada)) {
      setFechaSeleccionada(fechas[0] || '');
    }
  }, [fechas.join(','), fechaSeleccionada]);

  const slotsDelDia = (slotsPorFecha[fechaSeleccionada] || []).filter((slot) => {
    const horaNum = parseInt(slot.start_time.split(':')[0], 10);
    if (jornada === 'manana') return horaNum < 13;
    if (jornada === 'tarde') return horaNum >= 13;
    return true;
  });

  const formatearFechaLegible = (fechaStr) => {
    if (!fechaStr) return '';
    const [year, month, day] = fechaStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const opciones = { weekday: 'long', day: 'numeric', month: 'long' };
    const formateada = date.toLocaleDateString('es-ES', opciones);
    return formateada.charAt(0).toUpperCase() + formateada.slice(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', boxSizing: 'border-box' }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px' }}>
          <span style={{ fontSize: '12px', fontWeight: '700', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Día
          </span>
          <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
            {fechas.length} {fechas.length === 1 ? 'día disponible' : 'días disponibles'}
          </span>
        </div>

        {fechas.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              color: '#64748b',
              fontSize: '13px',
              padding: '20px 14px',
              background: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
            }}
          >
            No hay horarios disponibles por el momento.
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              gap: '8px',
              overflowX: 'auto',
              paddingBottom: '6px',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            {fechas.map((fecha) => {
              const [year, month, day] = fecha.split('-').map(Number);
              const date = new Date(year, month - 1, day);
              const nombreDia = date.toLocaleDateString('es-ES', { weekday: 'short' }).toUpperCase();
              const numeroDia = date.getDate();
              const nombreMes = date.toLocaleDateString('es-ES', { month: 'short' }).toUpperCase();
              const isSelected = fechaSeleccionada === fecha;

              return (
                <button
                  key={fecha}
                  type="button"
                  onClick={() => setFechaSeleccionada(fecha)}
                  style={{
                    minWidth: '72px',
                    padding: '10px 8px',
                    borderRadius: '12px',
                    border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                    background: isSelected ? 'linear-gradient(180deg, #0369a1 0%, #0284c7 100%)' : '#ffffff',
                    color: isSelected ? '#ffffff' : '#0f172a',
                    boxShadow: isSelected ? '0 8px 16px -6px rgba(2, 132, 199, 0.45)' : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ fontSize: '10px', fontWeight: '700', opacity: isSelected ? 0.9 : 0.65 }}>{nombreDia}</span>
                  <span style={{ fontSize: '19px', fontWeight: '700', lineHeight: '1.15' }}>{numeroDia}</span>
                  <span style={{ fontSize: '10px', fontWeight: '600', opacity: isSelected ? 0.9 : 0.6 }}>{nombreMes}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {fechas.length > 0 && (
        <div
          style={{
            background: '#ffffff',
            padding: '14px',
            borderRadius: '12px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a' }}>
              {formatearFechaLegible(fechaSeleccionada)}
            </span>

            <div style={{ display: 'flex', background: '#f1f5f9', padding: '2px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'manana', label: 'Mañana' },
                { id: 'tarde', label: 'Tarde' },
              ].map((op) => (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => setJornada(op.id)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    background: jornada === op.id ? '#ffffff' : 'transparent',
                    color: jornada === op.id ? '#0369a1' : '#475569',
                    fontWeight: '700',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>

          {slotsDelDia.length === 0 ? (
            <p style={{ fontSize: '13px', color: '#64748b', textAlign: 'center', margin: '10px 0' }}>
              No hay horarios disponibles en este bloque.
            </p>
          ) : (
            <div
              style={{
                maxHeight: '210px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))',
                gap: '8px',
              }}
            >
              {slotsDelDia.map((slot, index) => {
                const valorSlot = `${slot.slot_date}|${slot.start_time}`;
                const isSelected = slotSeleccionado === valorSlot;

                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => onChange(valorSlot)}
                    style={{
                      padding: '10px 6px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                      background: isSelected ? '#0284c7' : '#ffffff',
                      color: isSelected ? '#ffffff' : '#0f172a',
                      boxShadow: isSelected ? '0 6px 14px -6px rgba(2, 132, 199, 0.45)' : 'none',
                      fontSize: '13px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    {slot.start_time.slice(0, 5)} hrs
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}