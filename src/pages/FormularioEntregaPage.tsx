import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Mail,
  MapPin,
  UserCheck,
  Users,
} from 'lucide-react';
import { usePermisos } from '../auth/usePermisos';
import { ComboboxCreatable } from '../components/ComboboxCreatable';
import { VerDetallesError } from '../components/ErrorBoundary';
import {
  SelectorColaboradorDirectorio,
  type ModoCapturaColaborador,
} from '../components/SelectorColaboradorDirectorio';
import { SelectorInventario } from '../components/SelectorInventario';
import { SelectorProcesador } from '../components/SelectorProcesador';
import { buscarEntregasActivasPorPersona } from '../data/sharepoint';
import {
  directorioService,
  mapearPerfilAFormulario,
  type DirectorioService,
  type PerfilColaboradorDirectorio,
} from '../services/directorioService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';
import { mapInventarioAEntrega } from '../services/inventarioService';

interface CamposDesdeDirectorio {
  responsable: boolean;
  cedula: boolean;
  cargo: boolean;
  correo: boolean;
  ubicacionFisica: boolean;
  departamento: boolean;
  sede: boolean;
  jefeNombre: boolean;
  correoJefe: boolean;
}

const CAMPOS_DESDE_DIRECTORIO_INICIAL: CamposDesdeDirectorio = {
  responsable: false,
  cedula: false,
  cargo: false,
  correo: false,
  ubicacionFisica: false,
  departamento: false,
  sede: false,
  jefeNombre: false,
  correoJefe: false,
};

interface CamposDesdeInventario {
  equipoNombre: boolean;
  placaActivo: boolean;
  serialEquipo: boolean;
  marca: boolean;
  modelo: boolean;
  procesador: boolean;
  memoriaRam: boolean;
  almacenamiento: boolean;
  propietario: boolean;
}

const CAMPOS_DESDE_INVENTARIO_INICIAL: CamposDesdeInventario = {
  equipoNombre: false,
  placaActivo: false,
  serialEquipo: false,
  marca: false,
  modelo: false,
  procesador: false,
  memoriaRam: false,
  almacenamiento: false,
  propietario: false,
};
import {
  useCentrosOperativos,
  useModelosEquipo,
  useUbicacionesFisicas,
} from '../data/catalogosFormulario';
import {
  ALMACENAMIENTOS,
  MEMORIAS_RAM,
  PLANTILLAS_ENTREGA,
} from '../data/formOptions';
import {
  buscarProductoPorNombre,
  CATEGORIAS,
  ETIQUETA_SERIE,
  TIPO_POR_CATEGORIA,
  validarAsignaciones,
  verificarSeriesDisponibles,
  type AsignacionesEntrega,
  type AsignacionCombo,
  type ResultadoGuardado,
} from '../data/entregasStock';
import { datosEntregaBloqueados } from '../data/firma';
import {
  claveComparacionTexto,
  normalizarEspacios,
  useMarcas,
} from '../data/marcas';
import {
  buscarProductoComboPorNombre,
  esSinSerie,
  normalizarSerie,
  sonCategoriasIguales,
  SIN_SERIE,
  type ProductoStock,
} from '../data/stock';
import type {
  CategoriaPeriferico,
  EntregaEquipo,
  FichaTecnicaTarget,
  ItemInventarioEntrega,
  PerifericoAsignado,
  PlantillaEntrega,
  ScreenId,
} from '../data/types';

interface FormularioEntregaPageProps {
  productos: ProductoStock[];
  /** Entregas registradas para detectar equipos activos asignados al colaborador. */
  entregas?: EntregaEquipo[];
  /** Ubicaciones ya registradas en las entregas (sugerencias del selector). */
  ubicacionesSugeridas: string[];
  initialEntrega?: EntregaEquipo;
  onSaveEntrega: (
    nuevaEntrega: EntregaEquipo,
    asignaciones: AsignacionesEntrega,
    combo?: AsignacionCombo | null
  ) => Promise<ResultadoGuardado>;
  onNavigate: (screen: ScreenId) => void;
  onAbrirFichaTecnica?: (target: FichaTecnicaTarget) => void;
  onTriggerToast: (
    title: string,
    desc: string,
    icon?: string,
    action?: { label: string; onAction: () => void }
  ) => void;
  onGenerarActa?: (entrega: EntregaEquipo) => void;
  /** Permite inyectar un servicio de directorio en pruebas. */
  directorioServicio?: DirectorioService;
}

interface PeripheralSlotConfig {
  key: CategoriaPeriferico;
  label: string;
  headerIcon: string;
  itemIcon: string;
}

const PERIPHERAL_SLOTS: PeripheralSlotConfig[] = [
  {
    key: 'diadema',
    label: 'Diadema / Headset Corporativo',
    headerIcon: 'headphones',
    itemIcon: 'headset_mic',
  },
  {
    key: 'mouse',
    label: 'Mouse Ergonómico Corporativo',
    headerIcon: 'mouse',
    itemIcon: 'mouse',
  },
  {
    key: 'teclado',
    label: 'Teclado Corporativo',
    headerIcon: 'keyboard',
    itemIcon: 'keyboard',
  },
  {
    key: 'dock',
    label: 'Base / Docking Station',
    headerIcon: 'dock',
    itemIcon: 'hub',
  },
];

interface SlotForm {
  productoId: string;
  nombre: string;
  serie: string;
  sinSerie: boolean;
}

interface ComboSlotForm {
  productoId: string;
  nombre: string;
  serieCaja: string;
  sinSerieCaja: boolean;
  serieTeclado: string;
  sinSerieTeclado: boolean;
  serieMouse: string;
  sinSerieMouse: boolean;
}

interface OpcionProducto {
  id: string;
  nombre: string;
  /** null = producto actual de la entrega que ya no tiene stock disponible. */
  disponibles: number | null;
}

function etiquetaOpcion(opcion: OpcionProducto): string {
  if (opcion.disponibles === null) return `${opcion.nombre} (actual)`;
  const n = opcion.disponibles;
  return `${opcion.nombre} (${n} ${n === 1 ? 'disponible' : 'disponibles'})`;
}

function estadoInicialCombo(
  entrega: EntregaEquipo | undefined,
  productos: ProductoStock[]
): ComboSlotForm | null {
  if (!entrega?.comboEntregado || !entrega.comboEntregado.trim()) {
    return null;
  }
  const prod = buscarProductoComboPorNombre(productos, entrega.comboEntregado);
  const sinSerieCaja = esSinSerie(entrega.serieCaja || '');
  const sinSerieTeclado = esSinSerie(entrega.serieTeclado || '');
  const sinSerieMouse = esSinSerie(entrega.serieMouse || '');
  return {
    productoId: prod?.id ?? '',
    nombre: prod?.nombreProducto ?? entrega.comboEntregado.trim(),
    serieCaja: sinSerieCaja ? '' : normalizarSerie(entrega.serieCaja || ''),
    sinSerieCaja,
    serieTeclado: sinSerieTeclado ? '' : normalizarSerie(entrega.serieTeclado || ''),
    sinSerieTeclado,
    serieMouse: sinSerieMouse ? '' : normalizarSerie(entrega.serieMouse || ''),
    sinSerieMouse,
  };
}

function estadoInicialSlots(
  entrega: EntregaEquipo | undefined,
  productos: ProductoStock[]
): Record<CategoriaPeriferico, SlotForm | null> {
  const resultado = {} as Record<CategoriaPeriferico, SlotForm | null>;
  const eraCombo = Boolean(
    entrega?.comboEntregado && entrega.comboEntregado.trim()
  );
  for (const cat of CATEGORIAS) {
    if (eraCombo && (cat === 'teclado' || cat === 'mouse')) {
      resultado[cat] = null;
      continue;
    }
    const guardado = entrega?.perifericos.find((p) => p.categoria === cat);
    if (!guardado) {
      resultado[cat] = null;
      continue;
    }
    // Registros antiguos: la serie ya viene extraída de "(S/N: ...)" y el nombre queda solo "Marca Modelo".
    const producto = buscarProductoPorNombre(productos, cat, guardado.nombre);
    const sinSerie = esSinSerie(guardado.serial);
    resultado[cat] = {
      productoId: producto?.id ?? '',
      nombre: producto?.nombreProducto ?? guardado.nombre,
      serie: sinSerie || cat === 'dock' ? '' : normalizarSerie(guardado.serial),
      sinSerie,
    };
  }
  return resultado;
}


export function FormularioEntregaPage({
  productos,
  entregas = [],
  ubicacionesSugeridas,
  initialEntrega,
  onSaveEntrega,
  onNavigate,
  onAbrirFichaTecnica,
  onTriggerToast,
  onGenerarActa,
  directorioServicio = directorioService,
}: FormularioEntregaPageProps) {
  const permisos = usePermisos();
  const { marcas, crearMarca } = useMarcas();
  const {
    centros: centroOpciones,
    crearCentro,
    eliminarCentro,
    buscarCentroExistente,
  } = useCentrosOperativos();
  const {
    ubicaciones: ubicacionOpciones,
    crearUbicacion,
    eliminarUbicacion,
    buscarUbicacionExistente,
  } = useUbicacionesFisicas(ubicacionesSugeridas);
  const {
    modelos: modelosOpciones,
    crearModelo,
    eliminarModelo,
    buscarModeloExistente,
  } = useModelosEquipo();

  const [mostrarAgregarModelo, setMostrarAgregarModelo] = useState(false);
  const [nuevoModeloTexto, setNuevoModeloTexto] = useState('');
  const [guardandoModelo, setGuardandoModelo] = useState(false);
  const [errorModelo, setErrorModelo] = useState<string | null>(null);

  const [modalGestionarModelosAbierto, setModalGestionarModelosAbierto] =
    useState(false);
  const [modeloConfirmandoEliminar, setModeloConfirmandoEliminar] = useState<
    string | null
  >(null);
  const [eliminandoModelo, setEliminandoModelo] = useState(false);
  const [busquedaGestionModelos, setBusquedaGestionModelos] = useState('');

  // Purga cualquier persistencia residual en localStorage/sessionStorage para Centro Operativo y Ubicación Física
  useEffect(() => {
    try {
      const keys = [
        'contoso_centro_operativo',
        'contoso_ubicacion_fisica',
        'contoso_ultimo_centro_operativo',
        'contoso_ultima_ubicacion_fisica',
        'ultimoCentroOperativo',
        'ultimaUbicacionFisica',
      ];
      for (const k of keys) {
        window.localStorage?.removeItem(k);
        window.sessionStorage?.removeItem(k);
      }
    } catch {
      // Ignorar restricciones en entornos sandbox
    }
  }, []);

  const entregaBloqueada = initialEntrega
    ? datosEntregaBloqueados(initialEntrega)
    : false;

  // Sección 1: Funcionario (con soporte de directorio Microsoft Entra ID + modo manual)
  const [modoColaborador, setModoColaborador] =
    useState<ModoCapturaColaborador>(() => {
      if (!directorioServicio.estaDisponible()) return 'manual';
      if (initialEntrega && !initialEntrega.responsableEntraId) return 'manual';
      return 'directorio';
    });
  const [responsable, setResponsable] = useState(
    initialEntrega?.responsable ?? ''
  );
  const [cedula, setCedula] = useState(initialEntrega?.cedula ?? '');
  const [cargo, setCargo] = useState(initialEntrega?.cargo ?? '');
  const [correo, setCorreo] = useState(initialEntrega?.correo ?? '');
  const [celular, setCelular] = useState(initialEntrega?.celular ?? '');
  const [departamento, setDepartamento] = useState(
    initialEntrega?.departamento ?? ''
  );
  const [sede, setSede] = useState(initialEntrega?.sede ?? '');
  const [jefeNombre, setJefeNombre] = useState(
    initialEntrega?.jefeNombre ?? ''
  );
  const [correoJefe, setCorreoJefe] = useState(
    initialEntrega?.correoJefe ?? ''
  );
  const [responsableEntraId, setResponsableEntraId] = useState(
    initialEntrega?.responsableEntraId ?? ''
  );
  const [responsableUPN, setResponsableUPN] = useState(
    initialEntrega?.responsableUPN ?? ''
  );
  const [camposDesdeDirectorio, setCamposDesdeDirectorio] =
    useState<CamposDesdeDirectorio>(CAMPOS_DESDE_DIRECTORIO_INICIAL);
  const [tempPassword, setTempPassword] = useState(
    initialEntrega?.contrasena ?? ''
  );
  const [showPassword, setShowPassword] = useState(false);
  // Al abrir una nueva entrega, Centro Operativo y Ubicación Física quedan estrictamente vacíos ("")
  const [centroOperativo, setCentroOperativo] = useState(
    initialEntrega ? (initialEntrega.centroOperativo ?? '') : ''
  );
  const [ubicacionFisica, setUbicacionFisica] = useState(
    initialEntrega ? (initialEntrega.ubicacion ?? '') : ''
  );
  const [detalleErrorGuardado, setDetalleErrorGuardado] =
    useState<DetalleErrorConector | null>(null);

  const entregasActivasColaborador = useMemo(
    () =>
      buscarEntregasActivasPorPersona(entregas, {
        entraId: responsableEntraId,
        correo,
        excluirEntregaId: initialEntrega?.id,
      }),
    [entregas, responsableEntraId, correo, initialEntrega?.id]
  );

  const handleCambiarModoColaborador = (nuevoModo: ModoCapturaColaborador) => {
    setModoColaborador(nuevoModo);
    if (nuevoModo === 'manual') {
      // En modo manual (externos o de otro dominio) ResponsableEntraId siempre queda vacío.
      setResponsableEntraId('');
      setResponsableUPN('');
      setCamposDesdeDirectorio(CAMPOS_DESDE_DIRECTORIO_INICIAL);
    }
  };

  const handleSeleccionarColaboradorDirectorio = (
    perfil: PerfilColaboradorDirectorio
  ) => {
    const mapeo = mapearPerfilAFormulario(perfil);
    setModoColaborador('directorio');
    setResponsable(mapeo.responsable);
    setCorreo(mapeo.correo);
    setCargo(mapeo.cargo);
    setDepartamento(mapeo.departamento);
    setSede(mapeo.sede);
    setJefeNombre(mapeo.jefeNombre);
    setCorreoJefe(mapeo.correoJefe);
    setResponsableEntraId(mapeo.responsableEntraId);
    setResponsableUPN(mapeo.responsableUPN);

    // UBICACION = city, solo si existe en el directorio.
    if (mapeo.ubicacion) {
      setUbicacionFisica(mapeo.ubicacion);
    }

    // CC: sugerir solo si employeeId tiene valor; si no, queda manual y obligatorio.
    if (mapeo.cedulaSugerida) {
      setCedula(mapeo.cedulaSugerida);
    }

    // CENTRO_OPERATIVO nunca se autollena desde el directorio.
    setCamposDesdeDirectorio({
      responsable: Boolean(mapeo.responsable),
      cedula: Boolean(mapeo.cedulaSugerida),
      cargo: Boolean(mapeo.cargo),
      correo: Boolean(mapeo.correo),
      ubicacionFisica: Boolean(mapeo.ubicacion),
      departamento: Boolean(mapeo.departamento),
      sede: Boolean(mapeo.sede),
      jefeNombre: Boolean(mapeo.jefeNombre),
      correoJefe: Boolean(mapeo.correoJefe),
    });

    onTriggerToast(
      'Colaborador cargado desde el directorio',
      'Los campos del directorio se autollenaron y siguen siendo editables.',
      'person_check'
    );
  };

  // Sección 2: Equipo Principal
  const [equipoNombre, setEquipoNombre] = useState(
    initialEntrega?.equipoNombre ?? ''
  );
  const [placaActivo, setPlacaActivo] = useState(
    initialEntrega?.placaActivo ?? ''
  );
  const [serialEquipo, setSerialEquipo] = useState(
    initialEntrega?.serialEquipo ?? ''
  );
  const [marca, setMarca] = useState(initialEntrega?.marca ?? '');
  const [modelo, setModelo] = useState(initialEntrega?.modelo ?? '');
  const [procesador, setProcesador] = useState(
    initialEntrega?.procesador ?? ''
  );
  const [memoriaRam, setMemoriaRam] = useState(
    initialEntrega?.memoriaRam ?? ''
  );
  const [almacenamiento, setAlmacenamiento] = useState(
    initialEntrega?.almacenamiento ?? ''
  );
  const [propietario, setPropietario] = useState(
    initialEntrega?.propietario ?? ''
  );

  // Artículos seleccionados desde el selector general de Inventario (PASO 3)
  const [itemsInventario, setItemsInventario] = useState<
    ItemInventarioEntrega[]
  >(() => initialEntrega?.itemsInventario ?? []);
  const [selectorInventarioAbierto, setSelectorInventarioAbierto] =
    useState(false);
  const [equipoInventarioId, setEquipoInventarioId] = useState<string | null>(
    () => {
      const eq = initialEntrega?.itemsInventario?.find(
        (it) =>
          sonCategoriasIguales(it.categoria, 'Equipo de Cómputo') &&
          it.controlPorSerial
      );
      return eq ? eq.idInventario : null;
    }
  );
  const [camposDesdeInventario, setCamposDesdeInventario] =
    useState<CamposDesdeInventario>(CAMPOS_DESDE_INVENTARIO_INICIAL);

  // Sección 3: Periféricos seleccionados (desde Inventario_Stock, con serie individual)
  const [selectedPeripherals, setSelectedPeripherals] = useState<
    Record<CategoriaPeriferico, SlotForm | null>
  >(() => estadoInicialSlots(initialEntrega, productos));
  const [modoTecladoMouse, setModoTecladoMouse] = useState<
    'combo' | 'individuales'
  >(() => {
    if (initialEntrega) {
      return initialEntrega.comboEntregado &&
        initialEntrega.comboEntregado.trim()
        ? 'combo'
        : 'individuales';
    }
    return 'combo';
  });
  const [comboSlot, setComboSlot] = useState<ComboSlotForm | null>(() =>
    estadoInicialCombo(initialEntrega, productos)
  );
  const [openComboSelector, setOpenComboSelector] = useState(false);
  const [erroresForm, setErroresForm] = useState<string[]>([]);
  const [openSelectorCat, setOpenSelectorCat] =
    useState<CategoriaPeriferico | null>(null);
  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false);

  // Sección 4: Detalles de Entrega
  const [fechaEntrega, setFechaEntrega] = useState(
    initialEntrega?.fechaEntrega ?? ''
  );
  const [observaciones, setObservaciones] = useState(
    initialEntrega?.observaciones ?? ''
  );

  // Estado de sincronización botón primario
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'done'>(
    'idle'
  );

  const assignedCount =
    (selectedPeripherals.diadema ? 1 : 0) +
    (selectedPeripherals.dock ? 1 : 0) +
    (modoTecladoMouse === 'combo'
      ? comboSlot
        ? 1
        : 0
      : (selectedPeripherals.teclado ? 1 : 0) +
        (selectedPeripherals.mouse ? 1 : 0));

  const handleGeneratePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const rnd = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    setTempPassword(rnd);
    onTriggerToast(
      'Credencial Generada',
      'Se ha generado una nueva contraseña provisional segura.',
      'key'
    );
  };

  const handleCopyPassword = () => {
    navigator.clipboard?.writeText(tempPassword);
    onTriggerToast(
      'Credencial Copiada',
      'La contraseña provisional se copió al portapapeles.',
      'content_copy'
    );
  };

  const handleApplyTemplate = (tpl: PlantillaEntrega) => {
    setCargo(tpl.cargoSugerido);
    setEquipoNombre(tpl.equipoNombre);
    setMarca(tpl.marca);
    setModelo(tpl.modelo);
    setProcesador(tpl.procesador);
    setMemoriaRam(tpl.memoriaRam);
    setAlmacenamiento(tpl.almacenamiento);
    setPropietario(tpl.tipoAdquisicion);
    setCamposDesdeInventario(CAMPOS_DESDE_INVENTARIO_INICIAL);
    setShowTemplatesMenu(false);
    onTriggerToast(
      'Plantilla Aplicada',
      `Se cargó la configuración "${tpl.nombre}".`,
      'auto_stories'
    );
  };

  const modelosFiltradosGestion = useMemo(() => {
    const q = claveComparacionTexto(busquedaGestionModelos);
    if (!q) return modelosOpciones;
    return modelosOpciones.filter((m) =>
      claveComparacionTexto(m).includes(q)
    );
  }, [modelosOpciones, busquedaGestionModelos]);

  const handleGuardarNuevoModelo = async () => {
    if (guardandoModelo) return;
    const textoNormalizado = normalizarEspacios(nuevoModeloTexto);
    if (!textoNormalizado) {
      setErrorModelo('El nombre del modelo no puede estar vacío.');
      return;
    }
    const existente = buscarModeloExistente(textoNormalizado);
    if (existente) {
      setErrorModelo(`El modelo «${existente}» ya existe en las opciones.`);
      return;
    }

    setGuardandoModelo(true);
    setErrorModelo(null);
    try {
      const res = await crearModelo(textoNormalizado);
      setModelo(res.marca);
      setNuevoModeloTexto('');
      setMostrarAgregarModelo(false);
      onTriggerToast(
        'Modelo agregado',
        `El modelo «${res.marca}» se agregó a las opciones y quedó seleccionado.`,
        'check_circle'
      );
    } catch (err) {
      setErrorModelo(
        err instanceof Error ? err.message : 'No se pudo agregar el modelo.'
      );
    } finally {
      setGuardandoModelo(false);
    }
  };

  const handleCancelarNuevoModelo = () => {
    setMostrarAgregarModelo(false);
    setNuevoModeloTexto('');
    setErrorModelo(null);
  };

  const handleConfirmarEliminarModelo = async (mod: string) => {
    if (eliminandoModelo) return;
    setEliminandoModelo(true);
    try {
      await eliminarModelo(mod);
      // Si el modelo borrado estaba seleccionado en el formulario, el campo queda vacío
      if (claveComparacionTexto(modelo) === claveComparacionTexto(mod)) {
        setModelo('');
      }
      setModeloConfirmandoEliminar(null);
      onTriggerToast(
        'Modelo eliminado',
        `El modelo «${mod}» se quitó de las opciones disponibles.`,
        'check_circle'
      );
    } catch (err) {
      onTriggerToast(
        'Error al eliminar',
        err instanceof Error ? err.message : 'No se pudo eliminar el modelo.',
        'error'
      );
    } finally {
      setEliminandoModelo(false);
    }
  };

  const resetFormularioEntrega = () => {
    // Funcionario
    setModoColaborador(
      directorioServicio.estaDisponible() ? 'directorio' : 'manual'
    );
    setResponsable('');
    setCedula('');
    setCargo('');
    setCorreo('');
    setCelular('');
    setDepartamento('');
    setSede('');
    setJefeNombre('');
    setCorreoJefe('');
    setResponsableEntraId('');
    setResponsableUPN('');
    setCamposDesdeDirectorio(CAMPOS_DESDE_DIRECTORIO_INICIAL);
    setDetalleErrorGuardado(null);
    setTempPassword('');
    setShowPassword(false);

    // Centro operativo y Ubicación física limpios sin valor por defecto
    setCentroOperativo('');
    setUbicacionFisica('');

    // Equipo principal
    setEquipoNombre('');
    setPlacaActivo('');
    setSerialEquipo('');
    setMarca('');
    setModelo('');
    setProcesador('');
    setMemoriaRam('');
    setAlmacenamiento('');
    setPropietario('');

    // Periféricos y combo
    setItemsInventario([]);
    setSelectorInventarioAbierto(false);
    setEquipoInventarioId(null);
    setCamposDesdeInventario(CAMPOS_DESDE_INVENTARIO_INICIAL);
    setSelectedPeripherals(estadoInicialSlots(undefined, productos));
    setModoTecladoMouse('combo');
    setComboSlot(null);
    setOpenComboSelector(false);
    setOpenSelectorCat(null);
    setShowTemplatesMenu(false);

    // Detalles
    setFechaEntrega(new Date().toISOString().slice(0, 10));
    setObservaciones('');
    setErroresForm([]);

    // Controles de modelo
    setMostrarAgregarModelo(false);
    setNuevoModeloTexto('');
    setErrorModelo(null);
    setModeloConfirmandoEliminar(null);
  };


  const agregarNotaArticuloEnObservaciones = (
    obsActual: string,
    nombreArticulo: string,
    cantidad: number
  ): string => {
    const fragmento = `${nombreArticulo} x${cantidad}`;
    const limpia = obsActual.trim();
    const prefijo = 'Artículos entregados:';
    if (!limpia) {
      return `${prefijo} ${fragmento}`;
    }
    if (limpia.includes(fragmento)) {
      return limpia;
    }
    if (limpia.includes(prefijo)) {
      return `${limpia}, ${fragmento}`;
    }
    return `${limpia}\n${prefijo} ${fragmento}`;
  };

  const handleAgregarDelInventario = (
    prod: ProductoStock,
    cantidad: number
  ) => {
    const cantFinal = prod.controlPorSerial
      ? 1
      : Math.max(1, Math.min(prod.stock, Math.trunc(cantidad || 1)));
    const esEquipoComputoSerializado =
      sonCategoriasIguales(prod.categoria, 'Equipo de Cómputo') &&
      prod.controlPorSerial;
    const mapeoEquipo = esEquipoComputoSerializado
      ? mapInventarioAEntrega(prod)
      : null;

    setItemsInventario((prev) => {
      if (esEquipoComputoSerializado && mapeoEquipo) {
        const sinEquipoAnterior = prev.filter(
          (it) =>
            !(
              sonCategoriasIguales(it.categoria, 'Equipo de Cómputo') &&
              it.controlPorSerial
            ) &&
            it.idInventario !== equipoInventarioId &&
            it.idInventario !== prod.id
        );
        return [
          ...sinEquipoAnterior,
          {
            idInventario: prod.id,
            nombre: prod.nombreProducto,
            categoria: prod.categoria,
            tipoProducto: prod.tipoProductoTexto || prod.tipoProducto,
            serial: mapeoEquipo.serial,
            placa: mapeoEquipo.placa,
            cantidad: 1,
            controlPorSerial: true,
          },
        ];
      }

      const idxExistente = prev.findIndex((it) => it.idInventario === prod.id);
      if (idxExistente >= 0 && !prod.controlPorSerial) {
        const copia = [...prev];
        const actual = copia[idxExistente];
        copia[idxExistente] = {
          ...actual,
          cantidad: Math.min(prod.stock, actual.cantidad + cantFinal),
        };
        return copia;
      }
      if (idxExistente >= 0 && prod.controlPorSerial) {
        return prev;
      }
      return [
        ...prev,
        {
          idInventario: prod.id,
          nombre: prod.nombreProducto,
          categoria: prod.categoria,
          tipoProducto: prod.tipoProductoTexto || prod.tipoProducto,
          serial: prod.serial ? normalizarSerie(prod.serial) : '',
          placa: prod.placa || '',
          cantidad: cantFinal,
          controlPorSerial: prod.controlPorSerial,
        },
      ];
    });

    // PASO 3.3 / AUTOLLENADO DE EQUIPO DE CÓMPUTO DESDE INVENTARIO
    if (esEquipoComputoSerializado && mapeoEquipo) {
      const sugiereNombre =
        !equipoNombre.trim() ||
        camposDesdeInventario.equipoNombre ||
        Boolean(equipoInventarioId);
      if (sugiereNombre) {
        setEquipoNombre(mapeoEquipo.nombreEquipoSugerido);
      }
      setMarca(mapeoEquipo.marca);
      setModelo(mapeoEquipo.modelo);
      setSerialEquipo(mapeoEquipo.serial);
      setPlacaActivo(mapeoEquipo.placa);
      setProcesador(mapeoEquipo.procesador);
      setMemoriaRam(mapeoEquipo.ram);
      setAlmacenamiento(mapeoEquipo.almacenamiento);
      setPropietario(mapeoEquipo.propietario);
      setEquipoInventarioId(prod.id);
      setCamposDesdeInventario({
        equipoNombre:
          sugiereNombre && Boolean(mapeoEquipo.nombreEquipoSugerido),
        placaActivo: Boolean(mapeoEquipo.placa),
        serialEquipo: Boolean(mapeoEquipo.serial),
        marca: Boolean(mapeoEquipo.marca),
        modelo: Boolean(mapeoEquipo.modelo),
        procesador: Boolean(mapeoEquipo.procesador),
        memoriaRam: Boolean(mapeoEquipo.ram),
        almacenamiento: Boolean(mapeoEquipo.almacenamiento),
        propietario: Boolean(mapeoEquipo.propietario),
      });
      onTriggerToast(
        'Equipo autollenado',
        `Se cargaron los datos de ${prod.nombreProducto}${mapeoEquipo.serial ? ` (${mapeoEquipo.serial})` : ''}.`,
        'laptop_windows'
      );
      return;
    }

    if (prod.categoria === 'Periférico') {
      const tipoNorm = claveComparacionTexto(
        prod.tipoProductoTexto || prod.tipoProducto
      );
      const serieInicial = prod.serial ? normalizarSerie(prod.serial) : '';

      if (tipoNorm.includes('mouse') || tipoNorm.includes('raton')) {
        setModoTecladoMouse('individuales');
        setComboSlot(null);
        setSelectedPeripherals((prev) => ({
          ...prev,
          mouse: {
            productoId: prod.id,
            nombre: prod.nombreProducto,
            serie: serieInicial,
            sinSerie: false,
          },
        }));
        return;
      }
      if (tipoNorm.includes('teclado') || tipoNorm.includes('keyboard')) {
        setModoTecladoMouse('individuales');
        setComboSlot(null);
        setSelectedPeripherals((prev) => ({
          ...prev,
          teclado: {
            productoId: prod.id,
            nombre: prod.nombreProducto,
            serie: serieInicial,
            sinSerie: false,
          },
        }));
        return;
      }
      if (tipoNorm.includes('diadema') || tipoNorm.includes('headset')) {
        setSelectedPeripherals((prev) => ({
          ...prev,
          diadema: {
            productoId: prod.id,
            nombre: prod.nombreProducto,
            serie: serieInicial,
            sinSerie: false,
          },
        }));
        return;
      }
      if (tipoNorm.includes('base') || tipoNorm.includes('dock')) {
        setSelectedPeripherals((prev) => ({
          ...prev,
          dock: {
            productoId: prod.id,
            nombre: prod.nombreProducto,
            serie: '',
            sinSerie: false,
          },
        }));
        return;
      }
      if (tipoNorm.includes('combo')) {
        setModoTecladoMouse('combo');
        setSelectedPeripherals((prev) => ({
          ...prev,
          teclado: null,
          mouse: null,
        }));
        setComboSlot({
          productoId: prod.id,
          nombre: prod.nombreProducto,
          serieCaja: serieInicial,
          sinSerieCaja: false,
          serieTeclado: '',
          sinSerieTeclado: false,
          serieMouse: '',
          sinSerieMouse: false,
        });
        return;
      }
    }

    // Otros artículos (Red, Otro, o periféricos no estándar): agregar a OBSERVACIONES
    setObservaciones((prev) =>
      agregarNotaArticuloEnObservaciones(prev, prod.nombreProducto, cantFinal)
    );
  };

  const handleQuitarItemInventario = (idInventario: string) => {
    const itemQuitado = itemsInventario.find(
      (it) => it.idInventario === idInventario
    );
    const esEquipoComputo =
      idInventario === equipoInventarioId ||
      (sonCategoriasIguales(itemQuitado?.categoria, 'Equipo de Cómputo') &&
        Boolean(itemQuitado?.controlPorSerial));

    setItemsInventario((prev) =>
      prev.filter((it) => it.idInventario !== idInventario)
    );

    if (esEquipoComputo) {
      if (camposDesdeInventario.equipoNombre) {
        setEquipoNombre('');
      }
      setMarca('');
      setModelo('');
      setSerialEquipo('');
      setPlacaActivo('');
      setProcesador('');
      setMemoriaRam('');
      setAlmacenamiento('');
      setPropietario('');
      setEquipoInventarioId(null);
      setCamposDesdeInventario(CAMPOS_DESDE_INVENTARIO_INICIAL);
    }

    setSelectedPeripherals((prev) => {
      const copia = { ...prev };
      for (const cat of CATEGORIAS) {
        if (copia[cat]?.productoId === idInventario) {
          copia[cat] = null;
        }
      }
      return copia;
    });
    if (comboSlot?.productoId === idInventario) {
      setComboSlot(null);
    }
  };

  const handleCambiarCantidadItemInventario = (
    idInventario: string,
    nuevaCantidad: number
  ) => {
    const prod = productos.find((p) => p.id === idInventario);
    const maxStock = prod ? prod.stock : 999;
    const cantValidada = Math.max(
      1,
      Math.min(maxStock, Math.trunc(nuevaCantidad || 1))
    );
    setItemsInventario((prev) =>
      prev.map((it) =>
        it.idInventario === idInventario
          ? { ...it, cantidad: cantValidada }
          : it
      )
    );
  };

  const renderEtiquetaDesdeInventario = (visible: boolean) => {
    if (!visible) return null;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 font-body-sm text-[11px] font-semibold normal-case tracking-normal">
        <span className="material-symbols-outlined text-[13px]">
          inventory_2
        </span>
        <span>Desde inventario</span>
      </span>
    );
  };

  const renderEtiquetaDesdeDirectorio = (visible: boolean) => {
    if (!visible) return null;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 font-body-sm text-[11px] font-semibold normal-case tracking-normal">
        <UserCheck size={12} aria-hidden="true" />
        <span>Desde el directorio</span>
      </span>
    );
  };

  const cambiarModoTecladoMouse = (nuevoModo: 'combo' | 'individuales') => {
    if (nuevoModo === modoTecladoMouse) return;
    setModoTecladoMouse(nuevoModo);
    setOpenComboSelector(false);
    setOpenSelectorCat(null);

    if (nuevoModo === 'combo') {
      setSelectedPeripherals((prev) => ({
        ...prev,
        teclado: null,
        mouse: null,
      }));
      onTriggerToast(
        'Modo Combo activado',
        'Se cambió a entrega en combo. Los campos de teclado y mouse individuales se limpiaron.',
        'inventory_2'
      );
    } else {
      setComboSlot(null);
      onTriggerToast(
        'Modo Individuales activado',
        'Se cambió a periféricos individuales. Los datos del combo se limpiaron.',
        'devices_other'
      );
    }
  };

  /** Productos de tipo Combo con Activo = sí y Stock > 0 (más el actual, si ya no tiene stock). */
  const opcionesCombo = (): OpcionProducto[] => {
    const lista: OpcionProducto[] = productos
      .filter((p) => p.tipoProducto === 'Combo' && p.activo && p.stock > 0)
      .map((p) => ({ id: p.id, nombre: p.nombreProducto, disponibles: p.stock }));
    if (
      comboSlot &&
      !lista.some(
        (o) =>
          claveComparacionTexto(o.nombre) ===
          claveComparacionTexto(comboSlot.nombre)
      )
    ) {
      lista.unshift({
        id: comboSlot.productoId,
        nombre: comboSlot.nombre,
        disponibles: null,
      });
    }
    return lista;
  };

  const seleccionarComboProducto = (opcion: OpcionProducto) => {
    setComboSlot((prev) => {
      if (
        prev &&
        claveComparacionTexto(prev.nombre) ===
          claveComparacionTexto(opcion.nombre)
      ) {
        return prev;
      }
      return {
        productoId: opcion.id,
        nombre: opcion.nombre,
        serieCaja: '',
        sinSerieCaja: false,
        serieTeclado: '',
        sinSerieTeclado: false,
        serieMouse: '',
        sinSerieMouse: false,
      };
    });
    setOpenComboSelector(false);
  };

  const actualizarComboSlot = (cambios: Partial<ComboSlotForm>) => {
    setComboSlot((prev) => (prev ? { ...prev, ...cambios } : prev));
  };

  const erroresCamposCombo = useMemo(() => {
    if (!comboSlot) {
      return { caja: null, teclado: null, mouse: null };
    }
    const sCaja = comboSlot.sinSerieCaja
      ? ''
      : normalizarSerie(comboSlot.serieCaja);
    const sTeclado = comboSlot.sinSerieTeclado
      ? ''
      : normalizarSerie(comboSlot.serieTeclado);
    const sMouse = comboSlot.sinSerieMouse
      ? ''
      : normalizarSerie(comboSlot.serieMouse);
    const sDiadema = selectedPeripherals.diadema?.sinSerie
      ? ''
      : normalizarSerie(selectedPeripherals.diadema?.serie || '');

    let errCaja: string | null = null;
    let errTeclado: string | null = null;
    let errMouse: string | null = null;

    if (sCaja && !esSinSerie(sCaja)) {
      if (sCaja === sTeclado) errCaja = 'Esta serie coincide con la del teclado.';
      else if (sCaja === sMouse) errCaja = 'Esta serie coincide con la del mouse.';
      else if (sCaja === sDiadema)
        errCaja = 'Esta serie coincide con la de la diadema.';
    }

    if (sTeclado && !esSinSerie(sTeclado)) {
      if (sTeclado === sCaja) errTeclado = 'Esta serie coincide con la de la caja.';
      else if (sTeclado === sMouse)
        errTeclado = 'Esta serie coincide con la del mouse.';
      else if (sTeclado === sDiadema)
        errTeclado = 'Esta serie coincide con la de la diadema.';
    }

    if (sMouse && !esSinSerie(sMouse)) {
      if (sMouse === sCaja) errMouse = 'Esta serie coincide con la de la caja.';
      else if (sMouse === sTeclado)
        errMouse = 'Esta serie coincide con la del teclado.';
      else if (sMouse === sDiadema)
        errMouse = 'Esta serie coincide con la de la diadema.';
    }

    return { caja: errCaja, teclado: errTeclado, mouse: errMouse };
  }, [comboSlot, selectedPeripherals.diadema]);

  /** Productos del TipoProducto con Activo = sí y Stock > 0 (más el actual, si ya no tiene stock). */
  const opcionesPara = (categoria: CategoriaPeriferico): OpcionProducto[] => {
    const tipo = TIPO_POR_CATEGORIA[categoria];
    const lista: OpcionProducto[] = productos
      .filter((p) => p.tipoProducto === tipo && p.activo && p.stock > 0)
      .map((p) => ({ id: p.id, nombre: p.nombreProducto, disponibles: p.stock }));
    const actual = selectedPeripherals[categoria];
    if (
      actual &&
      !lista.some(
        (o) =>
          claveComparacionTexto(o.nombre) ===
          claveComparacionTexto(actual.nombre)
      )
    ) {
      lista.unshift({
        id: actual.productoId,
        nombre: actual.nombre,
        disponibles: null,
      });
    }
    return lista;
  };

  const seleccionarProducto = (
    categoria: CategoriaPeriferico,
    opcion: OpcionProducto
  ) => {
    setSelectedPeripherals((prev) => {
      const actual = prev[categoria];
      if (
        actual &&
        claveComparacionTexto(actual.nombre) ===
          claveComparacionTexto(opcion.nombre)
      ) {
        return prev;
      }
      // Unidad distinta: la serie se captura de nuevo.
      return {
        ...prev,
        [categoria]: {
          productoId: opcion.id,
          nombre: opcion.nombre,
          serie: '',
          sinSerie: false,
        },
      };
    });
    setOpenSelectorCat(null);
  };

  const actualizarSlot = (
    categoria: CategoriaPeriferico,
    cambios: Partial<SlotForm>
  ) => {
    setSelectedPeripherals((prev) => {
      const actual = prev[categoria];
      if (!actual) return prev;
      return { ...prev, [categoria]: { ...actual, ...cambios } };
    });
  };

  const construirAsignaciones = (): AsignacionesEntrega => {
    const resultado: AsignacionesEntrega = {};
    const categoriasAProcesar =
      modoTecladoMouse === 'combo'
        ? (['diadema', 'dock'] as const)
        : CATEGORIAS;
    for (const cat of categoriasAProcesar) {
      const sel = selectedPeripherals[cat];
      if (!sel) continue;
      resultado[cat] = {
        categoria: cat,
        productoId: sel.productoId,
        nombre: sel.nombre,
        // La Base no lleva serie.
        serie:
          cat === 'dock'
            ? ''
            : sel.sinSerie
              ? SIN_SERIE
              : normalizarSerie(sel.serie),
      };
    }
    return resultado;
  };

  const buildNewRecord = (
    asignaciones: AsignacionesEntrega,
    comboData: AsignacionCombo | null
  ): EntregaEquipo => {
    const parts = responsable.trim().split(/\s+/);
    const iniciales =
      parts.length >= 2
        ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
        : (responsable.slice(0, 2) || 'TI').toUpperCase();

    const perifericosList: PerifericoAsignado[] = [];
    if (asignaciones.diadema) {
      perifericosList.push({
        categoria: 'diadema',
        icono: 'headset_mic',
        nombre: asignaciones.diadema.nombre,
        serial: asignaciones.diadema.serie,
      });
    }

    if (comboData) {
      perifericosList.push({
        categoria: 'teclado',
        icono: 'keyboard',
        nombre: `${comboData.nombre} (combo)`,
        serial: comboData.serieTeclado,
      });
      perifericosList.push({
        categoria: 'mouse',
        icono: 'mouse',
        nombre: `${comboData.nombre} (combo)`,
        serial: comboData.serieMouse,
      });
    } else {
      if (asignaciones.teclado) {
        perifericosList.push({
          categoria: 'teclado',
          icono: 'keyboard',
          nombre: asignaciones.teclado.nombre,
          serial: asignaciones.teclado.serie,
        });
      }
      if (asignaciones.mouse) {
        perifericosList.push({
          categoria: 'mouse',
          icono: 'mouse',
          nombre: asignaciones.mouse.nombre,
          serial: asignaciones.mouse.serie,
        });
      }
    }

    if (asignaciones.dock) {
      perifericosList.push({
        categoria: 'dock',
        icono: 'dock',
        nombre: asignaciones.dock.nombre,
        serial: '',
      });
    }

    const centroCode = centroOperativo.toLowerCase().includes('norte')
      ? 'sede-norte'
      : centroOperativo.toLowerCase().includes('sur')
        ? 'sede-sur'
        : centroOperativo.toLowerCase().includes('remoto')
          ? 'remoto'
          : 'sede-norte';

    const ubicacionCode = ubicacionFisica.toLowerCase().includes('piso 3')
      ? 'p2'
      : ubicacionFisica.toLowerCase().includes('administrativo')
        ? 'admin'
        : ubicacionFisica.toLowerCase().includes('home')
          ? 'home'
          : 'p4';

    return {
      id: initialEntrega?.id ?? '',
      iniciales,
      avatarBgClass: 'bg-primary-container',
      avatarTextClass: 'text-on-primary',
      responsable: responsable.trim(),
      contrasena: tempPassword,
      cedula: cedula.trim(),
      cargo: cargo.trim(),
      correo: correo.trim(),
      celular: celular.trim(),
      centroOperativo,
      centroCodigo: centroCode,
      centroIcono: 'location_city',
      ubicacion: ubicacionFisica,
      ubicacionCodigo: ubicacionCode,
      ubicacionIcono: 'meeting_room',
      responsableEntraId:
        modoColaborador === 'manual' ? '' : responsableEntraId.trim(),
      responsableUPN:
        modoColaborador === 'manual' ? '' : responsableUPN.trim(),
      departamento: departamento.trim(),
      sede: sede.trim(),
      jefeNombre: jefeNombre.trim(),
      correoJefe: correoJefe.trim(),
      equipoNombre: equipoNombre.trim(),
      equipoIcono: 'laptop_windows',
      placaActivo: placaActivo.trim(),
      serialEquipo: serialEquipo.trim(),
      marcaModeloDetalle: [marca, modelo].filter(Boolean).join(' '),
      marca,
      modelo,
      propietario,
      adquisicionIcono: propietario.includes('Propio')
        ? 'apartment'
        : 'verified_user',
      procesador,
      memoriaRam,
      almacenamiento,
      perifericos: perifericosList,
      fechaEntrega:
        fechaEntrega.trim() || new Date().toISOString().slice(0, 10),
      observaciones,
      estadoFirma: initialEntrega?.estadoFirma ?? 'Borrador',
      correoColaborador:
        correo.trim() || initialEntrega?.correoColaborador?.trim() || '',
      rutaPdf: initialEntrega?.rutaPdf ?? '',
      generadoPor: initialEntrega?.generadoPor ?? '',
      fechaEnvioFirma: initialEntrega?.fechaEnvioFirma ?? '',
      fechaFirma: initialEntrega?.fechaFirma ?? '',
      firmadoPor: initialEntrega?.firmadoPor ?? '',
      comentarioFirma: initialEntrega?.comentarioFirma ?? '',
      comboEntregado: comboData?.nombre ?? '',
      serieCaja: comboData?.serieCaja ?? '',
      serieTeclado:
        comboData?.serieTeclado ?? (asignaciones.teclado?.serie || ''),
      serieMouse:
        comboData?.serieMouse ?? (asignaciones.mouse?.serie || ''),
      itemsInventario: itemsInventario.map((item) => {
        let serialFinal = item.serial;
        let placaFinal = item.placa;
        if (
          sonCategoriasIguales(item.categoria, 'Equipo de Cómputo') &&
          item.controlPorSerial
        ) {
          if (serialEquipo.trim()) {
            serialFinal = normalizarSerie(serialEquipo);
          }
          if (placaActivo.trim()) {
            placaFinal = placaActivo.trim();
          }
        } else if (item.categoria === 'Periférico') {
          const tipoNorm = claveComparacionTexto(item.tipoProducto || '');
          if (
            (tipoNorm.includes('mouse') || tipoNorm.includes('raton')) &&
            asignaciones.mouse?.productoId === item.idInventario
          ) {
            serialFinal = asignaciones.mouse.serie || serialFinal;
          } else if (
            (tipoNorm.includes('teclado') || tipoNorm.includes('keyboard')) &&
            asignaciones.teclado?.productoId === item.idInventario
          ) {
            serialFinal = asignaciones.teclado.serie || serialFinal;
          } else if (
            (tipoNorm.includes('diadema') || tipoNorm.includes('headset')) &&
            asignaciones.diadema?.productoId === item.idInventario
          ) {
            serialFinal = asignaciones.diadema.serie || serialFinal;
          } else if (
            tipoNorm.includes('combo') &&
            comboData?.productoId === item.idInventario
          ) {
            serialFinal = comboData.serieCaja || serialFinal;
          }
        }
        return {
          ...item,
          serial: serialFinal,
          placa: placaFinal,
        };
      }),
      estadoEntrega: initialEntrega?.estadoEntrega ?? 'Activa',
      fechaDevolucion: initialEntrega?.fechaDevolucion ?? '',
      observacionesDevolucion: initialEntrega?.observacionesDevolucion ?? '',
      devueltoPor: initialEntrega?.devueltoPor ?? '',
    };
  };

  const handleSubmit = async () => {
    if (syncState !== 'idle') return;
    if (entregaBloqueada) {
      onTriggerToast(
        'Acta bloqueada',
        'El acta ya fue enviada para firma y no puede editarse.',
        'lock'
      );
      return;
    }
    if (
      !responsable.trim() ||
      !cedula.trim() ||
      !placaActivo.trim() ||
      !equipoNombre.trim()
    ) {
      onTriggerToast(
        'Faltan datos obligatorios',
        'Completa responsable, CC, placa y nombre del equipo.',
        'error'
      );
      return;
    }
    if (!centroOperativo.trim() || !ubicacionFisica.trim()) {
      onTriggerToast(
        'Faltan datos obligatorios',
        'Completa el centro operativo y la ubicación física.',
        'error'
      );
      return;
    }
    if (!modelo.trim()) {
      onTriggerToast(
        'Faltan datos obligatorios',
        'Selecciona o ingresa el modelo específico del equipo.',
        'error'
      );
      return;
    }

    const comboData: AsignacionCombo | null =
      modoTecladoMouse === 'combo' && comboSlot
        ? {
            productoId: comboSlot.productoId,
            nombre: comboSlot.nombre,
            serieCaja: comboSlot.sinSerieCaja
              ? SIN_SERIE
              : normalizarSerie(comboSlot.serieCaja),
            serieTeclado: comboSlot.sinSerieTeclado
              ? SIN_SERIE
              : normalizarSerie(comboSlot.serieTeclado),
            serieMouse: comboSlot.sinSerieMouse
              ? SIN_SERIE
              : normalizarSerie(comboSlot.serieMouse),
          }
        : null;

    if (modoTecladoMouse === 'combo' && comboSlot) {
      if (
        erroresCamposCombo.caja ||
        erroresCamposCombo.teclado ||
        erroresCamposCombo.mouse
      ) {
        const errorMsg =
          erroresCamposCombo.caja ||
          erroresCamposCombo.teclado ||
          erroresCamposCombo.mouse ||
          'Las series de la caja, teclado y mouse deben ser distintas entre sí.';
        setErroresForm([errorMsg]);
        onTriggerToast('Series repetidas', errorMsg, 'error');
        return;
      }
    }

    const asignaciones = construirAsignaciones();
    const erroresSeries = validarAsignaciones(asignaciones, comboData);
    if (erroresSeries.length > 0) {
      setErroresForm(erroresSeries);
      onTriggerToast('Revise las series', erroresSeries[0], 'error');
      return;
    }

    setErroresForm([]);
    setDetalleErrorGuardado(null);
    setSyncState('syncing');

    // Comprobación de series duplicadas en servidor (bloquea e indica a quién y cuándo)
    try {
      await verificarSeriesDisponibles(asignaciones, initialEntrega, comboData);
    } catch (error) {
      const mensaje =
        error instanceof Error
          ? error.message
          : 'Una o más series ya se encuentran entregadas.';
      setErroresForm([mensaje]);
      onTriggerToast('Serie no disponible', mensaje, 'error');
      setSyncState('idle');
      return;
    }

    try {
      const recordToSave = buildNewRecord(asignaciones, comboData);
      const resultado = await onSaveEntrega(
        recordToSave,
        asignaciones,
        comboData
      );
      const record = resultado.entrega;
      const esNuevaEntrega = !initialEntrega;

      // Limpiar formulario centralizadamente tras guardado exitoso
      resetFormularioEntrega();
      const accionActa =
        esNuevaEntrega && permisos.generarActa && onGenerarActa
          ? {
              label: 'Generar acta',
              onAction: () => onGenerarActa(record),
            }
          : undefined;
      setSyncState('done');
      if (resultado.pendientes > 0 || resultado.avisos > 0) {
        onTriggerToast(
          'Entrega guardada con avisos',
          'La entrega se guardó, pero hay operaciones de stock por revisar. Vea el aviso en la parte superior.',
          'warning',
          accionActa
        );
      } else {
        onTriggerToast(
          initialEntrega ? 'Entrega actualizada' : 'Entrega guardada',
          `Expediente de ${record.responsable} guardado (${record.placaActivo}).`,
          'check_circle',
          accionActa
        );
      }
      onNavigate('relacion-de-entregas');
    } catch (error) {
      const detalle = extraerDetalleErrorConector(
        error,
        'No se pudo guardar la entrega en SharePoint.'
      );
      setDetalleErrorGuardado(detalle);
      setErroresForm([detalle.mensajeUsuario]);
      onTriggerToast('No se pudo guardar la entrega', detalle.mensajeUsuario, 'error');
    } finally {
      setSyncState('idle');
    }
  };

  const renderPeripheralSlot = (slot: PeripheralSlotConfig) => {
    const current = selectedPeripherals[slot.key];
    const isOpen = openSelectorCat === slot.key;
    const optionsForCat = opcionesPara(slot.key);
    const conSerie = slot.key !== 'dock';

    return (
      <div
        key={slot.key}
        className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-surface-container-low border border-surface-container hover:border-outline-variant/60 transition-colors"
      >
        <div className="flex items-center justify-between mb-0.5">
          <span className="font-label-caps text-label-caps text-on-surface-variant uppercase flex items-center gap-1.5 font-semibold">
            <span className="material-symbols-outlined text-[16px] text-primary">
              {slot.headerIcon}
            </span>
            <span>{slot.label}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps font-semibold">
            {current ? 'Asignado' : 'No incluye'}
          </span>
        </div>

        <div
          onClick={() => setOpenSelectorCat(isOpen ? null : slot.key)}
          className="flex items-center justify-between bg-surface-container-lowest px-3 py-2 rounded-lg border border-surface-container-highest cursor-pointer hover:border-primary transition-all shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded bg-surface-container flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                {slot.itemIcon}
              </span>
            </div>
            {current ? (
              <span className="font-title-sm text-title-sm text-on-surface truncate font-semibold">
                {current.nombre}
              </span>
            ) : (
              <span className="font-body-base text-body-base text-outline italic">
                No incluye
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pl-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenSelectorCat(isOpen ? null : slot.key);
              }}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-container text-outline hover:text-on-surface transition-colors"
              title="Cambiar periférico"
              aria-label={`Cambiar ${slot.label}`}
            >
              <span className="material-symbols-outlined text-[18px]">
                search
              </span>
            </button>
          </div>
        </div>

        {isOpen && (
          <div className="mt-1 p-2 rounded-lg bg-surface-container-lowest border border-outline-variant shadow-md flex flex-col gap-1">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-label-caps text-label-caps text-outline uppercase font-semibold">
                Productos disponibles en stock
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedPeripherals((prev) => ({
                    ...prev,
                    [slot.key]: null,
                  }));
                  setOpenSelectorCat(null);
                }}
                className="font-label-caps text-label-caps text-error hover:underline font-semibold"
              >
                No incluye
              </button>
            </div>
            {optionsForCat.map((item) => (
              <button
                key={`${item.id}-${item.nombre}`}
                type="button"
                onClick={() => seleccionarProducto(slot.key, item)}
                className="w-full text-left px-2.5 py-1.5 rounded hover:bg-surface-container-low flex items-center justify-between gap-2 transition-colors"
              >
                <span className="font-title-sm text-body-sm text-on-surface truncate">
                  {etiquetaOpcion(item)}
                </span>
                {item.disponibles === null && (
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps shrink-0">
                    Actual
                  </span>
                )}
              </button>
            ))}
            {optionsForCat.length === 0 && (
              <p className="px-2.5 py-2 font-body-sm text-body-sm text-outline">
                No hay productos de este tipo con stock disponible.
              </p>
            )}
          </div>
        )}

        {current && conSerie && (
          <div className="flex flex-col gap-1.5 pt-1.5">
            <label
              htmlFor={`serie-${slot.key}`}
              className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
            >
              Serie <span className="text-error">*</span>
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                barcode
              </span>
              <input
                id={`serie-${slot.key}`}
                type="text"
                aria-label={ETIQUETA_SERIE[slot.key]}
                value={current.sinSerie ? '' : current.serie}
                disabled={current.sinSerie}
                onChange={(e) =>
                  actualizarSlot(slot.key, {
                    serie: e.target.value.toUpperCase(),
                  })
                }
                onBlur={() =>
                  actualizarSlot(slot.key, {
                    serie: normalizarSerie(current.serie),
                  })
                }
                placeholder={
                  current.sinSerie
                    ? 'Se guardará «sin serie»'
                    : 'Serie visible del periférico'
                }
                className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm uppercase font-semibold disabled:opacity-60"
              />
            </div>
            <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
              <input
                type="checkbox"
                checked={current.sinSerie}
                onChange={(e) =>
                  actualizarSlot(slot.key, {
                    sinSerie: e.target.checked,
                    serie: e.target.checked ? '' : current.serie,
                  })
                }
                className="h-4 w-4 accent-primary"
              />
              <span>Sin serie visible</span>
            </label>
          </div>
        )}
      </div>
    );
  };

  const renderComboSlot = () => {
    const options = opcionesCombo();
    return (
      <div className="flex flex-col gap-2 p-3.5 rounded-lg bg-surface-container-lowest border border-surface-container hover:border-outline-variant/60 transition-colors">
        <div className="flex items-center justify-between mb-0.5">
          <span className="font-label-caps text-label-caps text-on-surface-variant uppercase flex items-center gap-1.5 font-semibold">
            <span className="material-symbols-outlined text-[16px] text-primary">
              inventory_2
            </span>
            <span>Combo Teclado + Mouse Corporativo</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps font-semibold">
            {comboSlot ? 'Asignado' : 'No incluye'}
          </span>
        </div>

        {/* Selector de Producto Combo */}
        <div
          onClick={() => setOpenComboSelector((prev) => !prev)}
          className="flex items-center justify-between bg-surface-container-low px-3 py-2 rounded-lg border border-surface-container-highest cursor-pointer hover:border-primary transition-all shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded bg-surface-container flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                inventory_2
              </span>
            </div>
            {comboSlot ? (
              <span className="font-title-sm text-title-sm text-on-surface truncate font-semibold">
                {comboSlot.nombre}
              </span>
            ) : (
              <span className="font-body-base text-body-base text-outline italic">
                Seleccionar producto combo (No incluye)
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pl-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenComboSelector((prev) => !prev);
              }}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-container text-outline hover:text-on-surface transition-colors"
              title="Cambiar combo"
              aria-label="Cambiar combo"
            >
              <span className="material-symbols-outlined text-[18px]">
                search
              </span>
            </button>
          </div>
        </div>

        {/* Desplegable de opciones Combo */}
        {openComboSelector && (
          <div className="mt-1 p-2 rounded-lg bg-surface-container-lowest border border-outline-variant shadow-md flex flex-col gap-1">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-label-caps text-label-caps text-outline uppercase font-semibold">
                Combos disponibles en stock
              </span>
              <button
                type="button"
                onClick={() => {
                  setComboSlot(null);
                  setOpenComboSelector(false);
                }}
                className="font-label-caps text-label-caps text-error hover:underline font-semibold"
              >
                No incluye
              </button>
            </div>
            {options.map((item) => (
              <button
                key={`${item.id}-${item.nombre}`}
                type="button"
                onClick={() => seleccionarComboProducto(item)}
                className="w-full text-left px-2.5 py-1.5 rounded hover:bg-surface-container-low flex items-center justify-between gap-2 transition-colors"
              >
                <span className="font-title-sm text-body-sm text-on-surface truncate">
                  {etiquetaOpcion(item)}
                </span>
                {item.disponibles === null && (
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps shrink-0">
                    Actual
                  </span>
                )}
              </button>
            ))}
            {options.length === 0 && (
              <p className="px-2.5 py-2 font-body-sm text-body-sm text-outline">
                No hay combos con stock disponible en Inventario_Stock.
              </p>
            )}
          </div>
        )}

        {/* Tres campos obligatorios de series cuando hay combo asignado */}
        {comboSlot && (
          <div className="flex flex-col gap-3 pt-3 border-t border-surface-container mt-1">
            <span className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
              Series del combo (3 series distintas)
            </span>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {/* 1. Serie de la caja */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="serie-combo-caja"
                  className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                >
                  Serie de la caja <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    inventory_2
                  </span>
                  <input
                    id="serie-combo-caja"
                    type="text"
                    aria-label="Serie de la caja del combo"
                    value={comboSlot.sinSerieCaja ? '' : comboSlot.serieCaja}
                    disabled={comboSlot.sinSerieCaja}
                    onChange={(e) =>
                      actualizarComboSlot({
                        serieCaja: e.target.value.toUpperCase(),
                      })
                    }
                    onBlur={() =>
                      actualizarComboSlot({
                        serieCaja: normalizarSerie(comboSlot.serieCaja),
                      })
                    }
                    placeholder={
                      comboSlot.sinSerieCaja
                        ? 'Se guardará «sin serie»'
                        : 'Serie visible de la caja'
                    }
                    className={`w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg font-code-mono text-code-mono text-on-surface placeholder:text-outline border ${
                      erroresCamposCombo.caja
                        ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
                        : 'border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20'
                    } focus:outline-none transition-all shadow-sm uppercase font-semibold disabled:opacity-60`}
                  />
                </div>
                <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={comboSlot.sinSerieCaja}
                    onChange={(e) =>
                      actualizarComboSlot({
                        sinSerieCaja: e.target.checked,
                        serieCaja: e.target.checked ? '' : comboSlot.serieCaja,
                      })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Sin serie visible</span>
                </label>
                {erroresCamposCombo.caja && (
                  <p className="flex items-center gap-1 font-body-sm text-body-sm text-error font-medium">
                    <span className="material-symbols-outlined text-[16px]">
                      error
                    </span>
                    <span>{erroresCamposCombo.caja}</span>
                  </p>
                )}
              </div>

              {/* 2. Serie del teclado */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="serie-combo-teclado"
                  className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                >
                  Serie del teclado <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    keyboard
                  </span>
                  <input
                    id="serie-combo-teclado"
                    type="text"
                    aria-label="Serie del teclado del combo"
                    value={
                      comboSlot.sinSerieTeclado ? '' : comboSlot.serieTeclado
                    }
                    disabled={comboSlot.sinSerieTeclado}
                    onChange={(e) =>
                      actualizarComboSlot({
                        serieTeclado: e.target.value.toUpperCase(),
                      })
                    }
                    onBlur={() =>
                      actualizarComboSlot({
                        serieTeclado: normalizarSerie(comboSlot.serieTeclado),
                      })
                    }
                    placeholder={
                      comboSlot.sinSerieTeclado
                        ? 'Se guardará «sin serie»'
                        : 'Serie visible del teclado'
                    }
                    className={`w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg font-code-mono text-code-mono text-on-surface placeholder:text-outline border ${
                      erroresCamposCombo.teclado
                        ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
                        : 'border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20'
                    } focus:outline-none transition-all shadow-sm uppercase font-semibold disabled:opacity-60`}
                  />
                </div>
                <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={comboSlot.sinSerieTeclado}
                    onChange={(e) =>
                      actualizarComboSlot({
                        sinSerieTeclado: e.target.checked,
                        serieTeclado: e.target.checked
                          ? ''
                          : comboSlot.serieTeclado,
                      })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Sin serie visible</span>
                </label>
                {erroresCamposCombo.teclado && (
                  <p className="flex items-center gap-1 font-body-sm text-body-sm text-error font-medium">
                    <span className="material-symbols-outlined text-[16px]">
                      error
                    </span>
                    <span>{erroresCamposCombo.teclado}</span>
                  </p>
                )}
              </div>

              {/* 3. Serie del mouse */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="serie-combo-mouse"
                  className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                >
                  Serie del mouse <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    mouse
                  </span>
                  <input
                    id="serie-combo-mouse"
                    type="text"
                    aria-label="Serie del mouse del combo"
                    value={comboSlot.sinSerieMouse ? '' : comboSlot.serieMouse}
                    disabled={comboSlot.sinSerieMouse}
                    onChange={(e) =>
                      actualizarComboSlot({
                        serieMouse: e.target.value.toUpperCase(),
                      })
                    }
                    onBlur={() =>
                      actualizarComboSlot({
                        serieMouse: normalizarSerie(comboSlot.serieMouse),
                      })
                    }
                    placeholder={
                      comboSlot.sinSerieMouse
                        ? 'Se guardará «sin serie»'
                        : 'Serie visible del mouse'
                    }
                    className={`w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg font-code-mono text-code-mono text-on-surface placeholder:text-outline border ${
                      erroresCamposCombo.mouse
                        ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
                        : 'border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20'
                    } focus:outline-none transition-all shadow-sm uppercase font-semibold disabled:opacity-60`}
                  />
                </div>
                <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={comboSlot.sinSerieMouse}
                    onChange={(e) =>
                      actualizarComboSlot({
                        sinSerieMouse: e.target.checked,
                        serieMouse: e.target.checked ? '' : comboSlot.serieMouse,
                      })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Sin serie visible</span>
                </label>
                {erroresCamposCombo.mouse && (
                  <p className="flex items-center gap-1 font-body-sm text-body-sm text-error font-medium">
                    <span className="material-symbols-outlined text-[16px]">
                      error
                    </span>
                    <span>{erroresCamposCombo.mouse}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col w-full pb-36">
      {/* 3. BREADCRUMBS & HEADER */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-6 border-b border-surface-container-high/60 mb-6">
        <div className="flex flex-col gap-1.5">
          <nav
            aria-label="Migas de pan"
            className="flex items-center gap-2 text-outline font-label-caps text-label-caps uppercase tracking-wider font-semibold"
          >
            <button
              type="button"
              onClick={() => onNavigate('relacion-de-entregas')}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              Relación de Entregas
            </button>
            <span className="text-outline-variant">/</span>
            <span className="text-primary font-bold">
              {initialEntrega
                ? 'Editar Entrega de Equipo'
                : 'Nueva Entrega de Equipo'}
            </span>
          </nav>

          <div className="flex items-center gap-3 flex-wrap pt-0.5">
            <h1 className="font-display-lg text-display-lg text-on-surface tracking-tight font-bold">
              {initialEntrega
                ? 'Editar Entrega de Equipo'
                : 'Registrar Nueva Entrega de Equipo'}
            </h1>
          </div>

          <p className="font-body-base text-body-base text-on-surface-variant max-w-4xl leading-relaxed">
            Diligencia los datos del funcionario, hardware principal y
            periféricos asignados a la entrega.
          </p>
        </div>

        {/* Quick Actions Header (oculto sin borrar) */}
        <div className="hidden relative items-center gap-2 self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowTemplatesMenu((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-lowest text-on-surface font-title-sm text-title-sm hover:bg-surface-container-low transition-colors shadow-sm border border-surface-container-highest"
          >
            <span className="material-symbols-outlined text-[18px] text-primary">
              auto_stories
            </span>
            <span>Cargar plantilla rápida</span>
            <span className="material-symbols-outlined text-[16px] text-outline">
              arrow_drop_down
            </span>
          </button>

          {showTemplatesMenu && (
            <div className="absolute right-0 top-12 w-80 bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl z-30 p-1.5 flex flex-col gap-1">
              <span className="px-2.5 py-1 font-label-caps text-label-caps text-outline uppercase">
                Perfiles de Hardware Estándar
              </span>
              {PLANTILLAS_ENTREGA.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-surface-container-low transition-colors flex flex-col gap-0.5"
                >
                  <span className="font-title-sm text-title-sm text-on-surface">
                    {tpl.nombre}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    {tpl.descripcion}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* 4. MAIN BODY: 2-COLUMN GRID (4 SECTIONS) */}
      <form
        id="delivery-form"
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* ============================================== */}
        {/* SECCIÓN 1: DATOS DEL FUNCIONARIO Y ASIGNACIÓN   */}
        {/* ============================================== */}
        <section className="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-5 shadow-sm border border-surface-container">
          {/* Card Header */}
          <div className="flex items-center justify-between pb-4 border-b border-surface-container">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-container/10 flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  badge
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  1. Datos del Funcionario y Asignación
                </h2>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Titular responsable y credenciales de acceso inicial
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-outline text-[20px]">
              verified_user
            </span>
          </div>

          {/* Selector de colaborador en directorio (Entra ID) + opción manual */}
          <SelectorColaboradorDirectorio
            modo={modoColaborador}
            onCambiarModo={handleCambiarModoColaborador}
            onSeleccionarColaborador={handleSeleccionarColaboradorDirectorio}
            colaboradorSeleccionadoNombre={
              responsableEntraId ? responsable : undefined
            }
            colaboradorSeleccionadoUPN={
              responsableEntraId ? responsableUPN || correo : undefined
            }
            disabled={entregaBloqueada}
            servicio={directorioServicio}
          />

          {/* Aviso no bloqueante si el colaborador ya tiene equipos asignados activos */}
          {entregasActivasColaborador.length > 0 && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 flex flex-col gap-2 text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  size={18}
                  className="text-amber-700 shrink-0 mt-0.5"
                />
                <div className="flex flex-col gap-1 min-w-0">
                  <span className="font-title-sm text-body-sm font-bold text-amber-950">
                    Esta persona ya tiene {entregasActivasColaborador.length}{' '}
                    {entregasActivasColaborador.length === 1
                      ? 'equipo asignado'
                      : 'equipos asignados'}
                  </span>
                  <span className="font-body-sm text-[12px] text-amber-900">
                    Aviso informativo (no bloquea el registro). Placas activas:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    {entregasActivasColaborador.map((ent) => {
                      const identificador =
                        ent.placaActivo || ent.serialEquipo || `#${ent.id}`;
                      return onAbrirFichaTecnica &&
                        (ent.placaActivo || ent.serialEquipo) ? (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() =>
                            onAbrirFichaTecnica({
                              modo: 'equipo',
                              consulta: ent.placaActivo || ent.serialEquipo,
                            })
                          }
                          title="Abrir ficha técnica de este equipo"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-lowest border border-amber-300 font-code-mono text-xs font-bold text-amber-950 hover:bg-amber-100 transition-colors cursor-pointer"
                        >
                          <span>{identificador}</span>
                          {ent.marcaModeloDetalle && (
                            <span className="font-sans font-normal text-[11px] text-amber-800">
                              · {ent.marcaModeloDetalle}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span
                          key={ent.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-lowest border border-amber-300 font-code-mono text-xs font-bold text-amber-950"
                        >
                          {identificador}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fields Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Responsable */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>
                  Responsable (Nombre Completo){' '}
                  <span className="text-error">*</span>
                </span>
                {renderEtiquetaDesdeDirectorio(
                  camposDesdeDirectorio.responsable
                )}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  person
                </span>
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={responsable}
                  onChange={(e) => setResponsable(e.target.value)}
                  placeholder="Ej: Ana María Torres"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Cédula / CC */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>
                  CC / Identificación <span className="text-error">*</span>
                </span>
                {renderEtiquetaDesdeDirectorio(camposDesdeDirectorio.cedula)}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  pin
                </span>
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={cedula}
                  onChange={(e) => setCedula(e.target.value)}
                  placeholder="Número de cédula"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Cargo */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>
                  Cargo / Rol <span className="text-error">*</span>
                </span>
                {renderEtiquetaDesdeDirectorio(camposDesdeDirectorio.cargo)}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  work
                </span>
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Ej: Líder Técnico Frontend"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Correo Corporativo */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>
                  Correo Corporativo <span className="text-error">*</span>
                </span>
                {renderEtiquetaDesdeDirectorio(camposDesdeDirectorio.correo)}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  mail
                </span>
                <input
                  type="email"
                  disabled={entregaBloqueada}
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  placeholder="usuario@example.com"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Contacto / Celular */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Contacto / Celular
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  smartphone
                </span>
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                  placeholder="+57 300 000 0000"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Departamento (desde directorio / editable) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>Departamento / Área</span>
                {renderEtiquetaDesdeDirectorio(
                  camposDesdeDirectorio.departamento
                )}
              </label>
              <div className="relative">
                <Building2
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
                />
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={departamento}
                  onChange={(e) => setDepartamento(e.target.value)}
                  placeholder="Ej: Tecnología e Innovación"
                  className="w-full h-10 pl-9 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Sede (officeLocation en directorio / editable) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>Sede</span>
                {renderEtiquetaDesdeDirectorio(camposDesdeDirectorio.sede)}
              </label>
              <div className="relative">
                <MapPin
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
                />
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={sede}
                  onChange={(e) => setSede(e.target.value)}
                  placeholder="Ej: Sede Norte - Piso 2"
                  className="w-full h-10 pl-9 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Jefe directo (JefeNombre) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>Jefe directo</span>
                {renderEtiquetaDesdeDirectorio(
                  camposDesdeDirectorio.jefeNombre
                )}
              </label>
              <div className="relative">
                <Users
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
                />
                <input
                  type="text"
                  disabled={entregaBloqueada}
                  value={jefeNombre}
                  onChange={(e) => setJefeNombre(e.target.value)}
                  placeholder="Nombre del jefe directo"
                  className="w-full h-10 pl-9 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Correo del jefe (interno: CorreoJefe) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>Correo del jefe</span>
                {renderEtiquetaDesdeDirectorio(
                  camposDesdeDirectorio.correoJefe
                )}
              </label>
              <div className="relative">
                <Mail
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
                />
                <input
                  type="email"
                  disabled={entregaBloqueada}
                  value={correoJefe}
                  onChange={(e) => setCorreoJefe(e.target.value)}
                  placeholder="jefe@example.com"
                  className="w-full h-10 pl-9 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm disabled:opacity-60"
                />
              </div>
            </div>

            {/* Contraseña Provisional con Toggle y Generador */}
            <div className="md:col-span-2 flex flex-col gap-2 bg-surface-container-low p-4 rounded-lg border border-surface-container">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="temp-password"
                  className="font-label-caps text-label-caps text-on-surface-variant uppercase flex items-center gap-1.5 font-semibold"
                >
                  <span className="material-symbols-outlined text-[16px] text-primary">
                    key
                  </span>
                  <span>Contraseña Provisional / Credencial Inicial</span>
                </label>
                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className="inline-flex items-center gap-1 text-primary hover:text-on-primary-fixed-variant font-label-caps text-label-caps uppercase tracking-wider font-bold transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    autorenew
                  </span>
                  <span>Generar Segura</span>
                </button>
              </div>
              <div className="relative flex items-center">
                <input
                  id="temp-password"
                  type={showPassword ? 'text' : 'password'}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-20 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="h-8 px-2 text-primary hover:text-on-primary-fixed-variant rounded transition-colors text-body-sm font-semibold"
                    title="Mostrar / Ocultar"
                  >
                    {showPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPassword}
                    className="w-8 h-8 flex items-center justify-center text-outline hover:text-primary rounded transition-colors"
                    title="Copiar credencial"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      content_copy
                    </span>
                  </button>
                </div>
              </div>
              <span className="font-body-sm text-body-sm text-outline">
                Contraseña provisional asignada al funcionario.
              </span>
            </div>

            {/* Centro Operativo */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Centro Operativo <span className="text-error">*</span>
              </label>
              <ComboboxCreatable
                value={centroOperativo}
                options={centroOpciones}
                onChange={setCentroOperativo}
                onCreateOption={crearCentro}
                onDeleteOption={eliminarCentro}
                buscarExistente={buscarCentroExistente}
                disabled={entregaBloqueada}
                placeholder="Seleccione o escriba un centro..."
                ariaLabel="Centro operativo"
                etiquetaLimpiar="Limpiar centro operativo"
                etiquetaMostrar="Mostrar centros operativos"
                etiquetaEliminar="Eliminar centro operativo"
                textoVacio="No hay centros operativos registrados. Escriba para agregar uno."
              />
            </div>

            {/* Ubicación Física */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold flex flex-wrap items-center gap-1.5">
                <span>
                  Ubicación Física <span className="text-error">*</span>
                </span>
                {renderEtiquetaDesdeDirectorio(
                  camposDesdeDirectorio.ubicacionFisica
                )}
              </label>
              <ComboboxCreatable
                value={ubicacionFisica}
                options={ubicacionOpciones}
                onChange={setUbicacionFisica}
                onCreateOption={crearUbicacion}
                onDeleteOption={eliminarUbicacion}
                buscarExistente={buscarUbicacionExistente}
                disabled={entregaBloqueada}
                placeholder="Seleccione o escriba una ubicación..."
                ariaLabel="Ubicación física"
                etiquetaLimpiar="Limpiar ubicación"
                etiquetaMostrar="Mostrar ubicaciones"
                etiquetaEliminar="Eliminar ubicación física"
                textoVacio="No hay ubicaciones registradas. Escriba para agregar una."
              />
            </div>
          </div>
        </section>

        {/* ============================================== */}
        {/* ARTÍCULOS DEL INVENTARIO (PASO 3) */}
        <section className="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-4 shadow-sm border border-surface-container">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-surface-container">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  inventory_2
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  Artículos del inventario
                </h2>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Selecciona equipos o periféricos de Inventario_Stock para autollenar y descontar stock al guardar
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={entregaBloqueada}
              onClick={() => setSelectorInventarioAbierto(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 h-10 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-xs transition-all disabled:opacity-50"
            >
              <span>+ Agregar del inventario</span>
            </button>
          </div>

          {itemsInventario.length === 0 ? (
            <div className="rounded-lg bg-surface-container-low border border-dashed border-outline-variant/60 px-4 py-5 text-center font-body-sm text-body-sm text-on-surface-variant">
              Aún no se han agregado artículos del inventario a esta entrega. Usa el botón{' '}
              <strong>+ Agregar del inventario</strong> o completa los campos manualmente.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {itemsInventario.map((item) => {
                const prodStock = productos.find(
                  (p) => p.id === item.idInventario
                );
                const maxStock = prodStock ? prodStock.stock : item.cantidad;
                return (
                  <div
                    key={item.idInventario}
                    className="rounded-lg border border-surface-container bg-surface-container-low px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex flex-col min-w-0 gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-title-sm text-body-base font-bold text-on-surface">
                          {item.nombre}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-label-caps text-[11px] font-semibold">
                          {item.categoria}
                        </span>
                        {item.serial && (
                          <span className="px-2 py-0.5 rounded bg-secondary-container text-on-secondary-fixed font-code-mono text-xs font-bold">
                            S/N: {item.serial}
                          </span>
                        )}
                        {item.placa && (
                          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface font-code-mono text-xs">
                            Placa: {item.placa}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {!item.controlPorSerial ? (
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor={`item-inv-cant-${item.idInventario}`}
                            className="text-xs font-semibold text-on-surface-variant"
                          >
                            Cant. (máx. {maxStock}):
                          </label>
                          <input
                            id={`item-inv-cant-${item.idInventario}`}
                            type="number"
                            min={1}
                            max={maxStock}
                            disabled={entregaBloqueada}
                            value={item.cantidad}
                            onChange={(e) =>
                              handleCambiarCantidadItemInventario(
                                item.idInventario,
                                Number(e.target.value)
                              )
                            }
                            className="w-16 h-8 px-2 rounded-md border border-surface-container-highest bg-surface-container-lowest font-code-mono text-sm text-center text-on-surface"
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-code-mono font-semibold text-on-surface-variant">
                            1 ud. (Serializado)
                          </span>
                          {sonCategoriasIguales(
                            item.categoria,
                            'Equipo de Cómputo'
                          ) && (
                            <button
                              type="button"
                              disabled={entregaBloqueada}
                              onClick={() => setSelectorInventarioAbierto(true)}
                              title="Cambiar equipo seleccionado del inventario"
                              className="h-8 px-2.5 rounded-md bg-surface-container-highest text-on-surface hover:bg-surface-container-high text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-[15px]">
                                swap_horiz
                              </span>
                              <span>Cambiar</span>
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={entregaBloqueada}
                        onClick={() =>
                          handleQuitarItemInventario(item.idInventario)
                        }
                        title="Quitar artículo de la entrega"
                        className="h-8 px-2.5 rounded-md bg-error-container/60 text-on-error-container hover:bg-error-container text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          close
                        </span>
                        <span>Quitar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <SelectorInventario
          open={selectorInventarioAbierto}
          onClose={() => setSelectorInventarioAbierto(false)}
          productos={productos}
          seleccionados={itemsInventario}
          onSelect={(prod, cant) => handleAgregarDelInventario(prod, cant)}
        />

        {/* SECCIÓN 2: ESPECIFICACIONES EQUIPO PRINCIPAL   */}
        {/* ============================================== */}
        <section className="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-5 shadow-sm border border-surface-container">
          {/* Card Header */}
          <div className="flex items-center justify-between pb-4 border-b border-surface-container">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-fixed shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  laptop_windows
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  2. Especificaciones del Equipo Principal
                </h2>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Hardware central asignado e identificación de inventario
                </span>
              </div>
            </div>
          </div>

          {/* Fields Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Nombre Equipo */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.equipoNombre
                )}{' '}
                Nombre del Equipo (Host / Tag){' '}
                <span className="text-error">*</span>
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  devices
                </span>
                <input
                  type="text"
                  value={equipoNombre}
                  onChange={(e) => setEquipoNombre(e.target.value)}
                  placeholder="Ej: AF0000_XXXXX - TIC00000_XXXXX"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
                />
              </div>
            </div>

            {/* Placa Corporativa Activo */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Placa de Activo Fijo <span className="text-error">*</span>{' '}
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.placaActivo
                )}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-primary text-[18px]">
                  qr_code_2
                </span>
                <input
                  type="text"
                  value={placaActivo}
                  onChange={(e) => setPlacaActivo(e.target.value.toUpperCase())}
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg font-code-mono text-code-mono text-primary font-bold tracking-wider border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm uppercase"
                />
              </div>
            </div>

            {/* Serial de Fabricante */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Serie del equipo <span className="text-error">*</span>{' '}
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.serialEquipo
                )}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  barcode
                </span>
                <input
                  type="text"
                  value={serialEquipo}
                  onChange={(e) =>
                    setSerialEquipo(e.target.value.toUpperCase())
                  }
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm uppercase font-semibold"
                />
              </div>
            </div>

            {/* Marca (con ComboboxCreatable) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Marca <span className="text-error">*</span>{' '}
                {renderEtiquetaDesdeInventario(camposDesdeInventario.marca)}
              </label>
              <ComboboxCreatable
                value={marca}
                options={marcas}
                onChange={setMarca}
                onCreateOption={crearMarca}
                placeholder="Seleccione o escriba una marca..."
                ariaLabel="Marca del equipo"
              />
            </div>

            {/* Modelo */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                  Modelo Específico <span className="text-error">*</span>{' '}
                  {renderEtiquetaDesdeInventario(camposDesdeInventario.modelo)}
                </label>
                <div className="flex items-center gap-2">
                  {!mostrarAgregarModelo && (
                    <button
                      type="button"
                      disabled={entregaBloqueada}
                      onClick={() => {
                        setMostrarAgregarModelo(true);
                        setErrorModelo(null);
                      }}
                      className="text-[12px] font-semibold text-primary hover:text-primary/80 flex items-center gap-0.5 transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        add
                      </span>
                      <span>+ Agregar modelo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={entregaBloqueada}
                    onClick={() => {
                      setModalGestionarModelosAbierto(true);
                      setBusquedaGestionModelos('');
                      setModeloConfirmandoEliminar(null);
                    }}
                    className="text-[12px] font-medium text-outline hover:text-on-surface flex items-center gap-0.5 transition-colors disabled:opacity-50"
                    title="Gestionar y borrar modelos"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      settings
                    </span>
                    <span>Gestionar modelos</span>
                  </button>
                </div>
              </div>

              {/* Formulario inline para agregar nuevo modelo */}
              {mostrarAgregarModelo && (
                <div className="p-2.5 rounded-lg bg-surface-container-low border border-surface-container flex flex-col gap-2 shadow-sm">
                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                    <input
                      type="text"
                      value={nuevoModeloTexto}
                      onChange={(e) => {
                        setNuevoModeloTexto(e.target.value);
                        setErrorModelo(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleGuardarNuevoModelo();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          handleCancelarNuevoModelo();
                        }
                      }}
                      placeholder="Escriba el nombre del nuevo modelo..."
                      disabled={guardandoModelo}
                      autoFocus
                      className="flex-1 min-w-[200px] h-9 px-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={guardandoModelo}
                        onClick={() => void handleGuardarNuevoModelo()}
                        className="h-9 px-3 rounded-lg bg-primary text-on-primary font-body-sm text-body-sm font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1 shadow-sm disabled:opacity-60"
                      >
                        {guardandoModelo ? (
                          <>
                            <span className="material-symbols-outlined text-[16px] animate-spin">
                              progress_activity
                            </span>
                            <span>Guardando…</span>
                          </>
                        ) : (
                          <span>Guardar</span>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={guardandoModelo}
                        onClick={handleCancelarNuevoModelo}
                        className="h-9 px-3 rounded-lg bg-surface-container text-on-surface-variant font-body-sm text-body-sm font-medium hover:bg-surface-container-high transition-colors"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                  {errorModelo && (
                    <span className="font-body-sm text-[12px] text-error flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">
                        error
                      </span>
                      <span>{errorModelo}</span>
                    </span>
                  )}
                </div>
              )}

              <div className="relative">
                <select
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  disabled={entregaBloqueada}
                  className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm disabled:opacity-60"
                >
                  <option value="">Seleccione un modelo...</option>
                  {modelo &&
                    !modelosOpciones.some(
                      (mod) =>
                        claveComparacionTexto(mod) ===
                        claveComparacionTexto(modelo)
                    ) && (
                      <option value={modelo}>{modelo}</option>
                    )}
                  {modelosOpciones.map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                  expand_more
                </span>
              </div>
            </div>

            {/* Procesador */}
            <SelectorProcesador
              value={procesador}
              onChange={setProcesador}
              disabled={entregaBloqueada}
              etiquetaAdicional={renderEtiquetaDesdeInventario(
                camposDesdeInventario.procesador
              )}
              onNotify={onTriggerToast}
            />

            {/* Memoria RAM */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Memoria RAM <span className="text-error">*</span>{' '}
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.memoriaRam
                )}
              </label>
              <div className="relative">
                <select
                  value={memoriaRam}
                  onChange={(e) => setMemoriaRam(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm"
                >
                  <option value="">Seleccione la RAM...</option>
                  {memoriaRam && !MEMORIAS_RAM.includes(memoriaRam) && (
                    <option value={memoriaRam}>{memoriaRam}</option>
                  )}
                  {MEMORIAS_RAM.map((ram) => (
                    <option key={ram} value={ram}>
                      {ram}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                  expand_more
                </span>
              </div>
            </div>

            {/* Almacenamiento */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Almacenamiento <span className="text-error">*</span>{' '}
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.almacenamiento
                )}
              </label>
              <div className="relative">
                <select
                  value={almacenamiento}
                  onChange={(e) => setAlmacenamiento(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm"
                >
                  <option value="">Seleccione almacenamiento...</option>
                  {almacenamiento &&
                    !ALMACENAMIENTOS.includes(almacenamiento) && (
                      <option value={almacenamiento}>{almacenamiento}</option>
                    )}
                  {ALMACENAMIENTOS.map((alm) => (
                    <option key={alm} value={alm}>
                      {alm}
                    </option>
                  ))}
                </select>
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                  expand_more
                </span>
              </div>
            </div>

            {/* Propietario / Adquisición */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Propietario{' '}
                {renderEtiquetaDesdeInventario(
                  camposDesdeInventario.propietario
                )}
              </label>
              <input
                type="text"
                value={propietario}
                onChange={(e) => setPropietario(e.target.value)}
                className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
              />
            </div>
          </div>
        </section>

        {/* ============================================== */}
        {/* SECCIÓN 3: ASIGNACIÓN DE PERIFÉRICOS (EN STOCK)*/}
        {/* ============================================== */}
        <section className="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-5 shadow-sm border border-surface-container">
          {/* Card Header */}
          <div className="flex items-center justify-between pb-4 border-b border-surface-container">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-tertiary-fixed flex items-center justify-center text-tertiary shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  devices_other
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  3. Asignación de Periféricos
                </h2>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Stock en tiempo real y serie individual por periférico
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps font-semibold">
              <span>{assignedCount} asignados</span>
            </span>
          </div>

          {/* Selectores de periféricos con soporte de modo Combo y modo Individuales */}
          <div className="flex flex-col gap-3.5">
            {/* 1. Diadema */}
            {renderPeripheralSlot(
              PERIPHERAL_SLOTS.find((s) => s.key === 'diadema')!
            )}

            {/* 2. Sección Teclado / Mouse con Conmutador */}
            <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low border border-surface-container">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-surface-container">
                <div className="flex flex-col gap-0.5">
                  <span className="font-title-sm text-title-sm text-on-surface font-bold flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-primary">
                      category
                    </span>
                    Teclado y Mouse
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    Selecciona si se entregan en caja conjunta (Combo) o como periféricos individuales
                  </span>
                </div>

                {/* Conmutador: Combo | Individuales */}
                <div
                  role="group"
                  aria-label="Modalidad de entrega de teclado y mouse"
                  className="inline-flex rounded-lg bg-surface-container p-1 border border-surface-container-highest shrink-0 self-start sm:self-auto"
                >
                  <button
                    type="button"
                    onClick={() => cambiarModoTecladoMouse('combo')}
                    className={`px-3 py-1.5 rounded-md font-label-caps text-label-caps font-bold transition-all flex items-center gap-1.5 ${
                      modoTecladoMouse === 'combo'
                        ? 'bg-primary text-on-primary shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      inventory_2
                    </span>
                    Combo (Caja)
                  </button>
                  <button
                    type="button"
                    onClick={() => cambiarModoTecladoMouse('individuales')}
                    className={`px-3 py-1.5 rounded-md font-label-caps text-label-caps font-bold transition-all flex items-center gap-1.5 ${
                      modoTecladoMouse === 'individuales'
                        ? 'bg-primary text-on-primary shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      devices_other
                    </span>
                    Individuales
                  </button>
                </div>
              </div>

              {modoTecladoMouse === 'combo' ? (
                renderComboSlot()
              ) : (
                <div className="flex flex-col gap-3.5 pt-1">
                  {renderPeripheralSlot(
                    PERIPHERAL_SLOTS.find((s) => s.key === 'teclado')!
                  )}
                  {renderPeripheralSlot(
                    PERIPHERAL_SLOTS.find((s) => s.key === 'mouse')!
                  )}
                </div>
              )}
            </div>

            {/* 3. Base / Docking Station */}
            {renderPeripheralSlot(
              PERIPHERAL_SLOTS.find((s) => s.key === 'dock')!
            )}
          </div>

          {erroresForm.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-2 px-3 py-2.5 rounded-lg bg-error-container/60 text-on-error-container font-body-sm text-body-sm"
            >
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                  error
                </span>
                <ul className="flex flex-col gap-0.5">
                  {erroresForm.map((mensaje) => (
                    <li key={mensaje}>{mensaje}</li>
                  ))}
                </ul>
              </div>
              {detalleErrorGuardado && (
                <VerDetallesError detalle={detalleErrorGuardado} />
              )}
            </div>
          )}
        </section>

        {/* ============================================== */}
        {/* SECCIÓN 4: DETALLES DE ENTREGA Y ACTA DIGITAL   */}
        {/* ============================================== */}
        <section className="bg-surface-container-lowest rounded-xl p-6 flex flex-col gap-5 shadow-sm border border-surface-container">
          {/* Card Header */}
          <div className="flex items-center justify-between pb-4 border-b border-surface-container">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-container/10 flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[24px]">
                  assignment_turned_in
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  4. Detalles de Entrega
                </h2>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Fecha de entrega y observaciones
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-outline text-[20px]">
              description
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {/* Grid Fecha y Modalidad */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Fecha de Entrega */}
              <div className="flex flex-col gap-1.5">
                <label className="font-label-caps text-label-caps text-on-surface-variant uppercase flex items-center justify-between font-semibold">
                  <span>
                    Fecha de Entrega <span className="text-error">*</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFechaEntrega(new Date().toISOString().slice(0, 10))
                    }
                    className="text-primary font-bold hover:underline"
                  >
                    Hoy
                  </button>
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    calendar_today
                  </span>
                  <input
                    type="date"
                    value={fechaEntrega}
                    onChange={(e) => setFechaEntrega(e.target.value)}
                    className="w-full h-10 pl-10 pr-4 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Observaciones / Estado físico */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase flex items-center justify-between font-semibold">
                <span>Observaciones y Estado Físico del Equipo</span>
                <span className="text-outline text-body-sm normal-case">
                  {observaciones.length} / 500 caracteres
                </span>
              </label>
              <textarea
                rows={4}
                maxLength={500}
                value={observaciones}
                disabled={entregaBloqueada}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Describe detalles de inspección física, cargadores o accesorios complementarios..."
                className="w-full p-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm resize-none"
              />
            </div>
          </div>
        </section>
      </form>

      {/* ============================================== */}
      {/* 5. STICKY BOTTOM BAR (BARRA DE CONTROL FIJA)    */}
      {/* ============================================== */}
      <aside
        aria-label="Acciones de guardado"
        className="fixed bottom-0 left-0 lg:left-64 right-0 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/30 py-3 px-margin-mobile lg:px-margin-desktop z-40 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-4"
      >
        {/* Left: Summary Pill Indicator */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px] text-primary">
              inventory_2
            </span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-title-sm text-title-sm text-on-surface font-semibold">
                Resumen de Asignación:
              </span>
              <span className="font-label-caps text-label-caps text-primary bg-primary-fixed px-2 py-0.5 rounded font-bold">
                1 Equipo Principal + {assignedCount} Periféricos
              </span>
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              Destinatario:{' '}
              <strong className="text-on-surface font-semibold">
                {responsable || 'Sin especificar'}
              </strong>{' '}
              ({cargo || 'Sin cargo'})
            </span>
          </div>
        </div>

        {/* Right: Action Buttons */}
        <div className="flex items-center gap-3 w-full sm:w-auto justify-end flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('relacion-de-entregas')}
            className="px-4 py-2 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface font-title-sm text-title-sm transition-colors shadow-sm"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={syncState === 'syncing' || entregaBloqueada}
            onClick={handleSubmit}
            className={`inline-flex items-center gap-2 px-5 py-2 rounded-lg text-on-primary font-title-sm text-title-sm shadow-sm transition-all focus:ring-2 focus:ring-primary focus:ring-offset-2 font-medium ${
              syncState === 'done'
                ? 'bg-emerald-700'
                : 'bg-primary hover:bg-on-primary-fixed-variant'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                syncState === 'syncing' ? 'animate-spin' : ''
              }`}
            >
              {syncState === 'syncing'
                ? 'sync'
                : syncState === 'done'
                  ? 'check_circle'
                  : 'save'}
            </span>
            <span>
              {syncState === 'syncing'
                ? 'Guardando entrega...'
                : syncState === 'done'
                  ? 'Entrega Guardada'
                  : 'Guardar Entrega'}
            </span>
          </button>
        </div>
      </aside>

      {/* Modal para Gestionar Modelos */}
      {modalGestionarModelosAbierto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-gestionar-modelos-titulo"
        >
          <div className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-surface-container-highest shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Cabecera */}
            <div className="flex items-center justify-between p-4 border-b border-surface-container">
              <div>
                <h3
                  id="modal-gestionar-modelos-titulo"
                  className="font-title-md text-title-md text-on-surface font-bold"
                >
                  Gestionar Modelos de Equipo
                </h3>
                <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                  Elimine modelos que ya no se utilizan. No afectará entregas registradas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalGestionarModelosAbierto(false);
                  setModeloConfirmandoEliminar(null);
                  setBusquedaGestionModelos('');
                }}
                className="w-8 h-8 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container flex items-center justify-center transition-colors"
                aria-label="Cerrar modal"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Buscador dentro del modal */}
            <div className="p-3 border-b border-surface-container bg-surface-container-low">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                  search
                </span>
                <input
                  type="text"
                  value={busquedaGestionModelos}
                  onChange={(e) => setBusquedaGestionModelos(e.target.value)}
                  placeholder="Buscar modelo..."
                  className="w-full h-9 pl-9 pr-3 bg-surface-container-lowest rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            {/* Lista de modelos */}
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5">
              {modelosFiltradosGestion.length === 0 ? (
                <div className="py-8 text-center text-outline font-body-sm text-body-sm">
                  No se encontraron modelos.
                </div>
              ) : (
                modelosFiltradosGestion.map((mod) => {
                  const estaConfirmando = modeloConfirmandoEliminar === mod;
                  const estaSeleccionado =
                    claveComparacionTexto(modelo) === claveComparacionTexto(mod);

                  if (estaConfirmando) {
                    return (
                      <div
                        key={mod}
                        className="p-3 rounded-lg bg-error-container/25 border border-error/30 flex flex-col gap-2"
                      >
                        <div className="flex items-start gap-2">
                          <span className="material-symbols-outlined text-[18px] text-error shrink-0 mt-0.5">
                            warning
                          </span>
                          <div className="flex flex-col text-left min-w-0">
                            <span className="font-body-sm text-body-sm font-semibold text-on-surface">
                              ¿Eliminar el modelo «{mod}»?
                            </span>
                            <span className="font-body-sm text-[11px] text-on-surface-variant leading-tight">
                              Se quitará de las opciones disponibles. NO modifica ni borra entregas ya registradas.
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 mt-1">
                          <button
                            type="button"
                            disabled={eliminandoModelo}
                            onClick={() => setModeloConfirmandoEliminar(null)}
                            className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-medium text-on-surface-variant bg-surface-container-lowest hover:bg-surface-container border border-outline-variant transition-colors"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={eliminandoModelo}
                            onClick={() => void handleConfirmarEliminarModelo(mod)}
                            className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-semibold text-white bg-error hover:bg-error/90 transition-colors flex items-center gap-1 shadow-sm disabled:opacity-60"
                          >
                            {eliminandoModelo ? (
                              <>
                                <span className="material-symbols-outlined text-[14px] animate-spin">
                                  progress_activity
                                </span>
                                <span>Eliminando…</span>
                              </>
                            ) : (
                              <>
                                <span className="material-symbols-outlined text-[14px]">
                                  delete
                                </span>
                                <span>Eliminar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={mod}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-lowest border border-surface-container hover:border-outline-variant/60 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[18px] text-outline shrink-0">
                          laptop_windows
                        </span>
                        <span className="font-body-base text-body-base text-on-surface truncate font-medium">
                          {mod}
                        </span>
                        {estaSeleccionado && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-primary-container text-on-primary shrink-0">
                            Seleccionado
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setModeloConfirmandoEliminar(mod)}
                        title={`Eliminar modelo ${mod}`}
                        aria-label={`Eliminar modelo ${mod}`}
                        className="w-8 h-8 rounded-md text-outline hover:text-error hover:bg-error-container/30 flex items-center justify-center transition-colors shrink-0"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          delete
                        </span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pie del modal */}
            <div className="p-3 border-t border-surface-container bg-surface-container-low flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setModalGestionarModelosAbierto(false);
                  setModeloConfirmandoEliminar(null);
                  setBusquedaGestionModelos('');
                }}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high font-body-sm text-body-sm font-semibold transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
