import { useId, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { useDescartar } from '@/modules/libroFiscal/confirmarDescartar';
import { rotuloNumeroFactura, type FacturaBuzon } from './facturasBuzon.repository';
import { FormularioFacturaBuzon } from './FormularioFacturaBuzon';

export function EditarFacturaBuzon({
  factura,
  onClose,
  onGuardada,
}: {
  factura: FacturaBuzon;
  onClose: () => void;
  onGuardada: (factura: FacturaBuzon) => void;
}) {
  const formId = useId();
  const [guardando, setGuardando] = useState(false);
  const [progresoMsg, setProgresoMsg] = useState('');
  const { marcarSucio, pedirCierre, dialogo } = useDescartar(onClose, guardando);

  return (
    <>
      <Modal
        title={`Editar factura · ${rotuloNumeroFactura(factura.facturaNumero)}`}
        size="lg"
        onClose={pedirCierre}
        footer={
          <>
            <button type="button" className="btn btn-ghost" disabled={guardando} onClick={pedirCierre}>
              Cancelar
            </button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={guardando}>
              {guardando ? (progresoMsg || 'Guardando corrección…') : 'Guardar corrección'}
            </button>
          </>
        }
      >
        <FormularioFacturaBuzon
          modo="editar"
          factura={factura}
          formId={formId}
          onDirtyChange={marcarSucio}
          onSavingChange={setGuardando}
          onProgresoChange={setProgresoMsg}
          onCancelar={pedirCierre}
          onGuardada={onGuardada}
        />
      </Modal>
      {dialogo}
    </>
  );
}
