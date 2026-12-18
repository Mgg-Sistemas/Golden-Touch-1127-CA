/* ============================================================
   Golden Touch · Menú desplegable de acciones (patrón Combustible)
   Agrupa botones secundarios en una lista desplegable compacta
   tanto para cabeceras de módulos (abajo) como para footers de
   modales en pantallas pequeñas (arriba).
   ============================================================ */

import { useEffect, useRef, useState } from 'react';

export interface MenuAccionItem {
  id: string;
  label: string;
  icon?: string;
  badge?: string | number | null;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}

interface Props {
  label: string;
  icon?: string;
  badge?: string | number | null;
  items: MenuAccionItem[];
  direccion?: 'down' | 'up';
  alinear?: 'left' | 'right';
  className?: string;
  variant?: 'ghost' | 'outline' | 'primary';
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function MenuAcciones({
  label,
  icon,
  badge,
  items,
  direccion = 'down',
  alinear = 'left',
  className = '',
  variant = 'ghost',
  size = 'sm',
  disabled = false,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [abierto]);

  const visibles = items.filter(Boolean);
  if (!visibles.length) return null;

  const btnCls = `btn ${size === 'sm' ? 'btn-sm' : ''} ${variant === 'primary' ? 'btn-primary' : variant === 'outline' ? 'btn-outline' : 'btn-ghost'} ${className}`.trim();

  return (
    <div ref={wrapRef} className="gt-menu-wrap">
      <button
        type="button"
        className={btnCls}
        disabled={disabled}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        {icon && <span>{icon}</span>}
        <span>{label}</span>
        {badge != null && badge !== '' && Number(badge) !== 0 && (
          <span className="gt-menu-badge">{badge}</span>
        )}
        <span style={{ fontSize: '.7em', opacity: 0.75 }}>{direccion === 'up' ? '▴' : '▾'}</span>
      </button>

      {abierto && (
        <div
          className={`gt-menu-pop ${direccion === 'up' ? 'up' : 'down'} ${alinear === 'right' ? 'right' : 'left'}`}
          role="menu"
        >
          {visibles.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className={`gt-menu-item ${it.danger ? 'danger' : ''}`}
              disabled={it.disabled}
              title={it.title}
              onClick={() => {
                setAbierto(false);
                it.onClick();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.45rem' }}>
                {it.icon && <span>{it.icon}</span>}
                <span>{it.label}</span>
              </span>
              {it.badge != null && it.badge !== '' && (
                <span className="gt-menu-badge">{it.badge}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
