import React, { useState, useRef } from 'react';
import { useAuth } from '../auth/useAuth';
import { cargarActaFirmada, formatearTamanoBytes } from '../services/actasFirmadasService';
import type { RegistroActaFirmada } from '../data/actasFirmadasTypes';

export interface ActaUploaderProps {
  asignacionId: number | string; // ID del registro en la lista de asignaciones o empleados
  empleadoNombre: string;
  placa?: string;
  correoUsuario?: string;
  onUploadSuccess: (fileUrl: string, acta?: RegistroActaFirmada) => void;
  onCancel?: () => void;
  className?: string;
  versionSugerida?: number;
}

export const ActaUploader: React.FC<ActaUploaderProps> = ({
  asignacionId,
  empleadoNombre,
  placa,
  correoUsuario,
  onUploadSuccess,
  onCancel,
  className = '',
  versionSugerida = 1,
}) => {
  const { sesion } = useAuth();
  const usuarioSesion = sesion?.nombre || sesion?.usuario || 'Personal TIC';

  const [file, setFile] = useState<File | null>(null);
  const [observaciones, setObservaciones] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const procesarArchivo = (selected?: File) => {
    if (!selected) return;

    if (
      selected.type !== 'application/pdf' &&
      !selected.name.toLowerCase().endsWith('.pdf')
    ) {
      setError('Solo se permiten archivos en formato PDF.');
      setFile(null);
      return;
    }

    if (selected.size > 30 * 1024 * 1024) {
      setError('El archivo excede el tamaño máximo permitido de 30 MB.');
      setFile(null);
      return;
    }

    setError(null);
    setFile(selected);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    procesarArchivo(selected);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const selected = e.dataTransfer.files?.[0];
    procesarArchivo(selected);
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Seleccione un archivo PDF antes de guardar.');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const actaGuardada = await cargarActaFirmada({
        entregaId: asignacionId,
        empleadoNombre,
        placa,
        correoUsuario,
        archivo: file,
        subidoPor: usuarioSesion,
        observaciones,
      });

      onUploadSuccess(
        actaGuardada.actaFirmadaRuta || actaGuardada.nombreArchivo,
        actaGuardada
      );
      setFile(null);
      setObservaciones('');
    } catch (err) {
      const mensaje =
        err instanceof Error
          ? err.message
          : 'No se pudo subir el acta firmada. Intenta nuevamente.';
      setError(mensaje);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className={`p-4 border rounded-xl bg-surface-container-lowest flex flex-col gap-3 shadow-xs border-surface-container ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-surface-container pb-2.5">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">
            upload_file
          </span>
          <div>
            <h4 className="font-title-sm text-title-sm font-bold text-on-surface">
              Subir Acta Firmada (PDF)
            </h4>
            <p className="font-body-sm text-[12px] text-on-surface-variant">
              Asociar documento escaneado o firmado digitalmente a {empleadoNombre}
            </p>
          </div>
        </div>

        {versionSugerida > 1 && (
          <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed text-[11px] font-semibold font-code-mono">
            Versión {versionSugerida}
          </span>
        )}
      </div>

      {/* Zona Drag & Drop / Input File */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-lg p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
          isDragOver
            ? 'border-primary bg-primary-container/20'
            : file
            ? 'border-brand-green/60 bg-emerald-50/40'
            : 'border-surface-container-highest hover:border-primary/50 bg-surface-container-low/40'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          onChange={handleFileChange}
          className="hidden"
          disabled={uploading}
        />

        {file ? (
          <div className="flex items-center gap-3 w-full justify-between">
            <div className="flex items-center gap-2.5 min-w-0 text-left">
              <span className="material-symbols-outlined text-[32px] text-red-600 shrink-0">
                picture_as_pdf
              </span>
              <div className="min-w-0">
                <span className="block font-title-sm text-body-sm font-semibold text-on-surface truncate">
                  {file.name}
                </span>
                <span className="block font-body-sm text-[12px] text-on-surface-variant font-code-mono">
                  {formatearTamanoBytes(file.size)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFile(null);
              }}
              disabled={uploading}
              className="p-1 rounded-full text-on-surface-variant hover:bg-surface-container hover:text-error transition-colors shrink-0"
              title="Quitar archivo seleccionado"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <span className="material-symbols-outlined text-[30px] text-outline">
              cloud_upload
            </span>
            <span className="font-title-sm text-body-sm text-on-surface font-medium">
              Arrastra y suelta el acta firmada en PDF aquí, o{' '}
              <span className="text-primary underline">haz clic para examinar</span>
            </span>
            <span className="font-body-sm text-[12px] text-outline">
              Formato admitido: PDF (Máx. 30 MB)
            </span>
          </div>
        )}
      </div>

      {/* Notas / Observaciones opcionales */}
      <div className="flex flex-col gap-1">
        <label
          htmlFor="acta-uploader-obs"
          className="font-label-caps text-[11px] uppercase tracking-wider text-on-surface-variant font-semibold"
        >
          Observaciones de la firma (opcional)
        </label>
        <input
          id="acta-uploader-obs"
          type="text"
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
          disabled={uploading}
          placeholder="Ej. Firmada en original físico escaneado / Firma electrónica"
          className="h-9 w-full rounded-lg border border-surface-container-highest bg-surface-container-lowest px-3 font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-body-sm text-[13px]"
        >
          <span className="material-symbols-outlined text-[18px] text-red-600 shrink-0">
            error
          </span>
          <span>{error}</span>
        </div>
      )}

      {/* Acciones */}
      <div className="flex items-center justify-end gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={uploading}
            className="px-3.5 py-2 text-body-sm font-semibold rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
        )}

        <button
          type="button"
          onClick={handleUpload}
          disabled={!file || uploading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-brand-green text-brand-black text-body-sm font-bold rounded-lg border border-brand-green-dark/30 hover:bg-brand-green-dark disabled:opacity-50 transition-colors shadow-xs"
        >
          {uploading ? (
            <>
              <span className="material-symbols-outlined text-[18px] animate-spin">
                sync
              </span>
              <span>Guardando en el expediente...</span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-[18px]">
                save
              </span>
              <span>Guardar Acta Firmada</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
