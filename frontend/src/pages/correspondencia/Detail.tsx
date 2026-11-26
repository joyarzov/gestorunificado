import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Chip,
  Link,
  Button,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  ListItemButton,
  CircularProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  TextField,
  MenuItem,
  ToggleButton,
  ToggleButtonGroup,
  Autocomplete,
} from '@mui/material'
import {
  ArrowBack as BackIcon,
  Edit as EditIcon,
  AttachFile as AttachIcon,
  Send as DerivacionIcon,
  Visibility as ViewIcon,
  Download as DownloadIcon,
  Close as CloseIcon,
  PictureAsPdf as PdfIcon,
  CheckCircle as CheckCircleIcon,
  Reply as ReplyIcon,
  Archive as ArchivarIcon,
  Unarchive as DesarchivarIcon,
  UploadFile as UploadIcon,
  PersonAdd as PersonAddIcon,
  TaskAlt as CumplidaIcon,
} from '@mui/icons-material'
import { correspondenciaAPI, AlcaldeInfo } from '../../api/correspondencia'
import { documentosAPI } from '../../api/gestor'
import { Correspondencia, Adjunto, Documento, Derivacion } from '../../types'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { useAuth } from '../../contexts/AuthContext'
import DerivacionDialog from '../../components/correspondencia/DerivacionDialog'
import IncorporarDialog from '../../components/correspondencia/IncorporarDialog'
import ConversacionHilo from '../../components/correspondencia/ConversacionHilo'
import FirmaGobModal, { FirmaParams } from '../../components/correspondencia/FirmaGobModal'
import ResumenGestion from '../../components/correspondencia/ResumenGestion'
import Snackbar from '@mui/material/Snackbar'

import { estadoCorrespondencia, TIPOS_DOCUMENTO_SALIDA } from '../../utils/estadoCorrespondencia'

const CorrespondenciaDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, actuandoComo, isAdmin, isOficial, isAlcalde, checkAuth } = useAuth()
  // Departamento "institucional": el del subrogado cuando hay actuando-como, el propio si no.
  const ctxDepartamentoId = actuandoComo?.departamento_id ?? user?.departamento_id
  // Id del contexto institucional (subrogado si actúa como; el propio si no).
  // Espeja al backend (User::contexto()->id), usado para validar el creador de una salida.
  const ctxUserId = actuandoComo?.id ?? user?.id

  // Quién puede subir/anular el PDF de una respuesta: Partes/admin, el Alcalde
  // (quien prepara las respuestas; incluye subrogante actuando como Alcalde) o
  // quien reservó el folio. Espeja validarSalida(creadorOPartes) del backend
  // para no mostrar acciones que el servidor rechazaría con 403.
  const puedeGestionarSalida = (r: Correspondencia) =>
    isAdmin() || isOficial() || isAlcalde() || r.usuario_id === ctxUserId
  const [correspondencia, setCorrespondencia] = useState<Correspondencia | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Derivacion dialog
  const [derivDialogOpen, setDerivDialogOpen] = useState(false)
  const [derivDialogReadOnly, setDerivDialogReadOnly] = useState(false)
  const [derivDialogMode, setDerivDialogMode] = useState<'alcalde' | 'funcionario'>('alcalde')
  const [incorporarDialogOpen, setIncorporarDialogOpen] = useState(false)
  const [alcaldeInfo, setAlcaldeInfo] = useState<AlcaldeInfo | null>(null)
  const [snackbar, setSnackbar] = useState({ open: false, message: '' })

  // Recibir derivación
  const [recibirLoading, setRecibirLoading] = useState(false)

  // FirmaGob modal (para Alcalde al marcar como recibida)
  const [firmaModalOpen, setFirmaModalOpen] = useState(false)
  const [firmaLoading, setFirmaLoading] = useState(false)
  const [firmaError, setFirmaError] = useState<string | null>(null)
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null)
  const [previewToken, setPreviewToken] = useState<string | null>(null)

  // Diálogo de éxito con providencia descargable
  const [acuseDialogOpen, setAcuseDialogOpen] = useState(false)
  const [acuseDerivacionId, setAcuseDerivacionId] = useState<number | null>(null)
  const [acuseLoading, setAcuseLoading] = useState(false)

  // Subir adjunto a la ficha (Partes/admin): para ingresos que quedaron sin
  // el documento adjunto. Espeja AdjuntoController::subirCorrespondencia.
  const adjuntoInputRef = useRef<HTMLInputElement>(null)
  const [adjuntoSubiendo, setAdjuntoSubiendo] = useState(false)

  const handleSubirAdjuntoFicha = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (adjuntoInputRef.current) adjuntoInputRef.current.value = ''
    if (!correspondencia || files.length === 0) return

    setAdjuntoSubiendo(true)
    const fallidos: string[] = []
    for (const file of files) {
      if (file.size > 30 * 1024 * 1024) {
        fallidos.push(`${file.name}: supera 30 MB`)
        continue
      }
      try {
        await correspondenciaAPI.subirAdjunto(correspondencia.id, file)
      } catch (err: any) {
        fallidos.push(`${file.name}: ${err?.response?.data?.message || 'error al subir'}`)
      }
    }
    setAdjuntoSubiendo(false)
    setSnackbar({
      open: true,
      message: fallidos.length ? fallidos.join(' · ') : 'Adjunto subido a la ficha',
    })
    if (id) loadCorrespondencia(parseInt(id))
  }

  // Cierre / reapertura del proceso (solo Alcalde)
  const [archivoLoading, setArchivoLoading] = useState(false)

  const handleArchivar = async () => {
    if (!correspondencia || !window.confirm(
      `¿Cerrar el proceso de ${correspondencia.folio || 'esta correspondencia'}? Quedará marcada como Completada y de solo lectura (solo el Alcalde puede reabrirla).`
    )) return
    setArchivoLoading(true)
    try {
      const res = await correspondenciaAPI.archivarCorrespondencia(correspondencia.id)
      setSnackbar({ open: true, message: res.message || 'Proceso cerrado' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo cerrar el proceso' })
    } finally {
      setArchivoLoading(false)
    }
  }

  const handleDesarchivar = async () => {
    if (!correspondencia) return
    setArchivoLoading(true)
    try {
      const res = await correspondenciaAPI.desarchivarCorrespondencia(correspondencia.id)
      setSnackbar({ open: true, message: res.message || 'Proceso reabierto' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo desarchivar' })
    } finally {
      setArchivoLoading(false)
    }
  }

  // Preparar respuesta (reserva de número de salida vinculada)
  const [respuestaOpen, setRespuestaOpen] = useState(false)
  const [respuestaForm, setRespuestaForm] = useState({ tipo_documento: 'oficio', materia: '', numero: '' })
  const [respuestaSerie, setRespuestaSerie] = useState<{ prefijo: string; anio: number } | null>(null)
  const [respuestaLoading, setRespuestaLoading] = useState(false)

  // Sugiere el siguiente correlativo de la serie y pre-llena el número (editable).
  const cargarSiguienteNumeroResp = async (tipo: string) => {
    try {
      const res = await correspondenciaAPI.salidaSiguienteNumero(tipo)
      setRespuestaForm((f) => ({ ...f, numero: String(res.data.numero) }))
      setRespuestaSerie({ prefijo: res.data.prefijo, anio: res.data.anio })
    } catch {
      setRespuestaSerie(null)
    }
  }

  const abrirRespuesta = () => {
    setRespuestaForm({ tipo_documento: 'oficio', materia: '', numero: '' })
    setRespuestaSerie(null)
    setRespuestaOpen(true)
    cargarSiguienteNumeroResp('oficio')
  }

  // Folio previsualizado a partir del número manual (mismo formato que el backend).
  const respuestaFolioPreview = respuestaSerie && respuestaForm.numero
    ? `${respuestaSerie.prefijo}-${respuestaSerie.anio}-${String(respuestaForm.numero).padStart(5, '0')}`
    : ''

  const handlePrepararRespuesta = async () => {
    if (!correspondencia) return
    setRespuestaLoading(true)
    try {
      const res = await correspondenciaAPI.salidaReservar({
        tipo_documento: respuestaForm.tipo_documento,
        materia: respuestaForm.materia.trim(),
        destinatario: correspondencia.remitente,
        respuesta_a_id: correspondencia.id,
        numero: respuestaForm.numero ? parseInt(respuestaForm.numero, 10) : undefined,
      })
      setRespuestaOpen(false)
      setRespuestaForm({ tipo_documento: 'oficio', materia: '', numero: '' })
      setSnackbar({ open: true, message: res.message || `Número reservado: ${res.data.folio}` })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo reservar el número' })
    } finally {
      setRespuestaLoading(false)
    }
  }

  // Subir/asociar documento de una respuesta (reserva del alcalde → cola de Partes).
  // Dos modos: 'pdf' = subir un PDF externo; 'cero_papel' = asociar un documento
  // de Cero Papel ya firmado.
  const [subirRespuesta, setSubirRespuesta] = useState<Correspondencia | null>(null)
  const [subirRespModo, setSubirRespModo] = useState<'pdf' | 'cero_papel'>('pdf')
  const [subirRespForm, setSubirRespForm] = useState({ destinatario: '', firmante: '' })
  const [subirRespArchivo, setSubirRespArchivo] = useState<File | null>(null)
  const [subirRespLoading, setSubirRespLoading] = useState(false)
  const subirRespFileRef = useRef<HTMLInputElement>(null)
  // Documentos de Cero Papel firmados disponibles para asociar
  const [docsCeroPapel, setDocsCeroPapel] = useState<Documento[]>([])
  const [docCeroPapel, setDocCeroPapel] = useState<Documento | null>(null)
  const [docsLoading, setDocsLoading] = useState(false)

  // Firmas efectivas (ya firmadas) de un documento de Cero Papel: se muestran
  // en vez de pedir el firmante a mano (el sistema ya sabe quién firmó).
  const firmasFirmadas = (doc: Documento | null) =>
    (doc?.firmas ?? []).filter((f) => f.estado === 'firmado')
  const firmantesTexto = (doc: Documento | null) =>
    firmasFirmadas(doc)
      .map((f) => f.usuario?.nombre || f.nombre_cargo || '—')
      .join(', ')

  const abrirSubirRespuesta = (r: Correspondencia) => {
    setSubirRespuesta(r)
    setSubirRespModo('pdf')
    setSubirRespForm({
      destinatario: r.remitente !== 'Por definir' ? r.remitente : (correspondencia?.remitente || ''),
      firmante: r.firmante_nombre || (user ? `${user.nombre}${user.cargo ? ', ' + user.cargo : ''}` : ''),
    })
    setSubirRespArchivo(null)
    setDocCeroPapel(null)
    // Cargar documentos firmados de Cero Papel para la opción de asociar.
    setDocsLoading(true)
    documentosAPI
      .listar({ estado: 'firmado', per_page: 50 })
      .then((res) => setDocsCeroPapel(res.data.data))
      .catch(() => setDocsCeroPapel([]))
      .finally(() => setDocsLoading(false))
  }

  const handleSubirRespuesta = async () => {
    if (!subirRespuesta) return
    if (subirRespModo === 'pdf' && !subirRespArchivo) return
    if (subirRespModo === 'cero_papel' && !docCeroPapel) return
    setSubirRespLoading(true)
    try {
      const res = subirRespModo === 'pdf'
        ? await correspondenciaAPI.salidaSubirDocumento(
            subirRespuesta.id, subirRespArchivo!, subirRespForm.destinatario, subirRespForm.firmante,
          )
        : await correspondenciaAPI.salidaAsociarDocumento(
            subirRespuesta.id, docCeroPapel!.id, subirRespForm.destinatario, subirRespForm.firmante || undefined,
          )
      setSubirRespuesta(null)
      setSnackbar({ open: true, message: res.message || 'Documento enviado a despacho' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo enviar el documento' })
    } finally {
      setSubirRespLoading(false)
    }
  }

  // Anular una reserva propia (folio queda en acta con motivo, no se reutiliza)
  const [anularTarget, setAnularTarget] = useState<Correspondencia | null>(null)
  const [anularMotivo, setAnularMotivo] = useState('')
  const [anularLoading, setAnularLoading] = useState(false)

  const handleAnularRespuesta = async () => {
    if (!anularTarget || !anularMotivo.trim()) return
    setAnularLoading(true)
    try {
      const res = await correspondenciaAPI.salidaAnular(anularTarget.id, anularMotivo.trim())
      setAnularTarget(null)
      setAnularMotivo('')
      setSnackbar({ open: true, message: res.message || 'Folio anulado' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo anular' })
    } finally {
      setAnularLoading(false)
    }
  }

  const handleDescargarRespuesta = async (r: Correspondencia) => {
    try {
      const blob = await correspondenciaAPI.salidaDescargarDocumento(r.id)
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${r.folio}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setSnackbar({ open: true, message: 'No se pudo descargar el documento' })
    }
  }

  // PDF Viewer
  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerUrl, setViewerUrl] = useState<string | null>(null)
  const [viewerName, setViewerName] = useState('')
  const [viewerLoading, setViewerLoading] = useState(false)

  useEffect(() => {
    if (id) {
      loadCorrespondencia(parseInt(id))
    }
  }, [id])

  // Cleanup object URL on unmount or when dialog closes
  useEffect(() => {
    return () => {
      if (viewerUrl) URL.revokeObjectURL(viewerUrl)
    }
  }, [viewerUrl])

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl)
    }
  }, [previewPdfUrl])

  const loadCorrespondencia = async (correspondenciaId: number) => {
    setLoading(true)
    setError('')
    try {
      const response = await correspondenciaAPI.obtener(correspondenciaId)
      setCorrespondencia(response.data)
    } catch (err: any) {
      // Mensaje accionable, no genérico: la causa más común es una petición
      // que falló o una sesión vencida a mitad de la navegación (el 401 ya
      // redirige al login desde el interceptor de axios).
      console.error(err)
      const status = err?.response?.status
      if (status === 403) {
        setError('No tienes acceso a esta correspondencia.')
      } else if (status === 404) {
        setError('Correspondencia no encontrada.')
      } else if (status === 429) {
        setError('Demasiadas solicitudes en poco tiempo. Espera unos segundos y reintenta.')
      } else {
        setError('No se pudo cargar la correspondencia. Revisa tu conexión y reintenta.')
      }
    } finally {
      setLoading(false)
    }
  }

  const isPendienteSinDerivaciones =
    correspondencia?.estado === 'pendiente' &&
    (!correspondencia?.derivaciones || correspondencia.derivaciones.length === 0)

  // El Alcalde puede derivar lo que está en su despacho y TAMBIÉN lo que ya
  // derivó, para sumar a alguien que se le olvidó. Espeja alcaldePuedeDerivar()
  // del backend; cada derivación nueva genera su propia providencia firmada.
  const puedeDerivarAlcalde = isAlcalde() && !!correspondencia
    && ['derivada_alcaldia', 'derivada_funcionario', 'en_proceso', 'completada'].includes(correspondencia.estado)

  // Providencias ya emitidas (una por derivación firmada). Antes se asumía una
  // sola por correspondencia; al poder derivar de nuevo son varias.
  const providencias = (correspondencia?.derivaciones ?? [])
    .filter((d) => !!d.folio)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))

  const handleDerivarAlcalde = async () => {
    try {
      const res = await correspondenciaAPI.obtenerAlcaldeInfo()
      setAlcaldeInfo(res.data)
      setDerivDialogReadOnly(true)
      setDerivDialogMode('alcalde')
      setDerivDialogOpen(true)
    } catch {
      setSnackbar({ open: true, message: 'No se pudo obtener info del Alcalde' })
    }
  }

  const handleDerivarFuncionario = () => {
    setAlcaldeInfo(null)
    setDerivDialogReadOnly(false)
    setDerivDialogMode('funcionario')
    setDerivDialogOpen(true)
  }

  /** Abre la providencia de UNA derivación (cada derivación firmada tiene la suya). */
  const handleVerProvidenciaDerivacion = async (derivacion: Derivacion) => {
    try {
      const blob = await correspondenciaAPI.descargarPdfDerivacion(derivacion.id)
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      setViewerName(`Providencia ${derivacion.folio ?? ''}`.trim())
      setViewerUrl(url)
      setViewerOpen(true)
    } catch (err) {
      console.error('Error al cargar providencia:', err)
      setSnackbar({ open: true, message: 'Error al cargar la providencia' })
    }
  }

  const handleVerProvidencia = async () => {
    if (!correspondencia) return
    try {
      const blob = await correspondenciaAPI.descargarProvidencia(correspondencia.id)
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      setViewerName('Providencia')
      setViewerUrl(url)
      setViewerOpen(true)
    } catch (err) {
      console.error('Error al cargar providencia:', err)
      setSnackbar({ open: true, message: 'Error al cargar la providencia' })
    }
  }

  const handleDerivacionSuccess = () => {
    setSnackbar({ open: true, message: 'Derivación realizada correctamente' })
    if (id) loadCorrespondencia(parseInt(id))
  }

  const handleIncorporarSuccess = () => {
    setSnackbar({ open: true, message: 'Funcionario incorporado a la correspondencia' })
    if (id) loadCorrespondencia(parseInt(id))
  }

  // Determinar si el funcionario puede marcar como recibida
  const isFuncionario = !isAdmin() && !isOficial() && !isAlcalde()
  // Coincide con el backend esDestinatario(): la derivación es para mí si va a mi
  // usuario, o si va al departamento (sin usuario) y es mi departamento. Filtrar
  // solo por departamento hacía que, con 2 destinatarios del mismo depto, el 2º
  // tomara la derivación del 1º y recibiera 403 al acusar.
  const esMiDerivacionPendiente = (d: { estado: string; usuario_destino_id?: number; departamento_destino_id?: number }) =>
    d.estado === 'pendiente' &&
    (d.usuario_destino_id === ctxUserId ||
      (d.usuario_destino_id == null && d.departamento_destino_id === ctxDepartamentoId))

  const derivacionPendienteParaUsuario = correspondencia?.estado === 'derivada_funcionario'
    ? correspondencia.derivaciones?.find(esMiDerivacionPendiente)
    : undefined

  /**
   * MI derivación, esté en el estado que esté. Mismo criterio de destinatario
   * que el backend (usuario, o departamento cuando la derivación no apunta a
   * una persona), para que con dos destinatarios del mismo departamento cada
   * uno actúe sobre la suya y no sobre la del otro.
   */
  const miDerivacion = correspondencia?.derivaciones?.find(
    (d) => d.usuario_destino_id === ctxUserId
      || (d.usuario_destino_id == null && d.departamento_destino_id === ctxDepartamentoId)
  )
  // Archivar es archivo PERSONAL: saca la correspondencia de la bandeja propia
  // sin tocar el proceso. Nada que ver con "Cerrar proceso", que es del Alcalde.
  const puedoArchivarMiDerivacion = isFuncionario && miDerivacion?.estado === 'recibido'
    && correspondencia?.estado !== 'archivado'
  const puedoDesarchivarMiDerivacion = isFuncionario && miDerivacion?.estado === 'archivado'
    && correspondencia?.estado !== 'archivado'

  // Marcar como cumplida: solo en derivaciones CON plazo, tras acusar recibo y
  // mientras la correspondencia siga activa. Es individual de este funcionario.
  const puedoMarcarCumplida = isFuncionario
    && miDerivacion?.estado === 'recibido'
    && !!miDerivacion?.fecha_limite_respuesta
    && !miDerivacion?.cumplida_at
    && correspondencia?.estado !== 'archivado'
    && !correspondencia?.respondida_at
  const miDerivacionCumplida = isFuncionario && !!miDerivacion?.cumplida_at

  // Derivación pendiente para el alcalde (cuando recibe desde Oficina de Partes)
  const derivacionPendienteParaAlcalde = isAlcalde() && correspondencia?.estado === 'derivada_alcaldia'
    ? correspondencia.derivaciones?.find(esMiDerivacionPendiente)
    : undefined

  // Archivo personal del funcionario (su derivación), distinto del cierre del proceso.
  const [archivoPersonalLoading, setArchivoPersonalLoading] = useState(false)

  const handleArchivarMiDerivacion = async () => {
    if (!miDerivacion) return
    setArchivoPersonalLoading(true)
    try {
      const res = await correspondenciaAPI.archivarDerivacion(miDerivacion.id)
      setSnackbar({ open: true, message: res.message || 'Archivada en tu bandeja' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo archivar' })
    } finally {
      setArchivoPersonalLoading(false)
    }
  }

  const handleDesarchivarMiDerivacion = async () => {
    if (!miDerivacion) return
    setArchivoPersonalLoading(true)
    try {
      const res = await correspondenciaAPI.desarchivarDerivacion(miDerivacion.id)
      setSnackbar({ open: true, message: res.message || 'Devuelta a tu bandeja' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo devolver a la bandeja' })
    } finally {
      setArchivoPersonalLoading(false)
    }
  }

  const handleMarcarCumplida = async () => {
    if (!miDerivacion) return
    setArchivoPersonalLoading(true)
    try {
      const res = await correspondenciaAPI.marcarCumplida(miDerivacion.id)
      setSnackbar({ open: true, message: res.message || 'Marcada como cumplida' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setSnackbar({ open: true, message: err?.response?.data?.message || 'No se pudo marcar como cumplida' })
    } finally {
      setArchivoPersonalLoading(false)
    }
  }

  const handleMarcarRecibida = async () => {
    const derivacion = derivacionPendienteParaUsuario || derivacionPendienteParaAlcalde
    if (!derivacion) return

    if (isAlcalde()) {
      // El Alcalde debe firmar con FirmaGob — primero generar la vista previa de la providencia
      setFirmaError(null)
      setRecibirLoading(true)
      try {
        const { blob, token } = await correspondenciaAPI.previewRecibir(derivacion.id)
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
        setPreviewPdfUrl(url)
        setPreviewToken(token)
        setFirmaModalOpen(true)
      } catch (err: any) {
        setFirmaError(err?.response?.data?.message || 'No se pudo generar la vista previa de la providencia.')
        setFirmaModalOpen(true)
      } finally {
        setRecibirLoading(false)
      }
      return
    }

    // Funcionario: marcar directamente sin firma
    setRecibirLoading(true)
    try {
      await correspondenciaAPI.recibirDerivacion(derivacion.id)
      setSnackbar({ open: true, message: 'Correspondencia marcada como recibida' })
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err) {
      console.error('Error al marcar como recibida:', err)
      setSnackbar({ open: true, message: 'Error al marcar como recibida' })
    } finally {
      setRecibirLoading(false)
    }
  }

  const revokePreview = () => {
    if (previewPdfUrl) {
      URL.revokeObjectURL(previewPdfUrl)
    }
    setPreviewPdfUrl(null)
    setPreviewToken(null)
  }

  const handleFirmarRecepcion = async ({ otp, firmaY, firmaPage, firmaCol, desatendida, firmaRect }: FirmaParams) => {
    const derivacion = derivacionPendienteParaAlcalde
    if (!derivacion) return
    setFirmaLoading(true)
    setFirmaError(null)
    try {
      await correspondenciaAPI.recibirDerivacion(
        derivacion.id,
        otp,
        firmaY,
        firmaPage,
        firmaCol,
        previewToken ?? undefined,
        desatendida,
        firmaRect,
      )
      // Refrescar el user para que el modo de firma elegido quede preseleccionado
      // la próxima vez (el backend ya persistió firma_modo_preferido).
      checkAuth()
      setFirmaModalOpen(false)
      revokePreview()
      setAcuseDerivacionId(derivacion.id)
      setAcuseDialogOpen(true)
      if (id) loadCorrespondencia(parseInt(id))
    } catch (err: any) {
      setFirmaError(err?.response?.data?.message || 'Error al firmar. Verifique el código OTP e intente nuevamente.')
    } finally {
      setFirmaLoading(false)
    }
  }

  const handleVerAcuse = async () => {
    if (!acuseDerivacionId) return
    setAcuseLoading(true)
    try {
      const blob = await correspondenciaAPI.descargarPdfDerivacion(acuseDerivacionId)
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      window.open(url, '_blank')
    } catch {
      setSnackbar({ open: true, message: 'Error al descargar la providencia' })
    } finally {
      setAcuseLoading(false)
    }
  }

  const handleVerAdjunto = async (adjunto: Adjunto) => {
    setViewerLoading(true)
    setViewerName(adjunto.nombre_archivo)
    setViewerOpen(true)
    try {
      const blob = await correspondenciaAPI.descargarAdjunto(adjunto.id)
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      setViewerUrl(url)
    } catch (err) {
      console.error('Error al cargar adjunto:', err)
    } finally {
      setViewerLoading(false)
    }
  }

  /**
   * Documento oficial de una SALIDA. No vive en la tabla de adjuntos sino en la
   * propia correspondencia (documento_ruta), así que hasta ahora el detalle decía
   * "Sin adjuntos" aunque el oficio despachado estuviera ahí: había que ir a
   * buscarlo a la pantalla de Salidas.
   */
  const handleVerDocumentoSalida = async () => {
    if (!correspondencia) return
    setViewerLoading(true)
    setViewerName(correspondencia.documento_nombre || `${correspondencia.folio}.pdf`)
    setViewerOpen(true)
    try {
      const blob = await correspondenciaAPI.salidaDescargarDocumento(correspondencia.id)
      setViewerUrl(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })))
    } catch (err: any) {
      // Sin permiso el visor quedaría girando para siempre: se cierra y se dice
      // por qué. Puede pasar a quien llega por el repositorio sin participar.
      setViewerOpen(false)
      setSnackbar({
        open: true,
        message: err?.response?.status === 403
          ? 'No tienes permiso para abrir el documento de esta salida.'
          : 'No se pudo abrir el documento de la salida.',
      })
    } finally {
      setViewerLoading(false)
    }
  }

  const handleDescargarDocumentoSalida = async () => {
    if (!correspondencia) return
    try {
      const blob = await correspondenciaAPI.salidaDescargarDocumento(correspondencia.id)
      const url = URL.createObjectURL(new Blob([blob]))
      const a = document.createElement('a')
      a.href = url
      a.download = correspondencia.documento_nombre || `${correspondencia.folio}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err: any) {
      setSnackbar({
        open: true,
        message: err?.response?.status === 403
          ? 'No tienes permiso para descargar el documento de esta salida.'
          : 'No se pudo descargar el documento de la salida.',
      })
    }
  }

  const handleDescargarAdjunto = async (adjunto: Adjunto) => {
    try {
      const blob = await correspondenciaAPI.descargarAdjunto(adjunto.id)
      const url = URL.createObjectURL(new Blob([blob]))
      const a = document.createElement('a')
      a.href = url
      a.download = adjunto.nombre_archivo
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Error al descargar adjunto:', err)
    }
  }

  const handleCloseViewer = () => {
    setViewerOpen(false)
    if (viewerUrl) {
      URL.revokeObjectURL(viewerUrl)
      setViewerUrl(null)
    }
  }

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    )
  }

  if (error || !correspondencia) {
    return (
      <Box>
        <Button startIcon={<BackIcon />} onClick={() => navigate(-1)} sx={{ mb: 2 }}>
          Volver
        </Button>
        <Alert
          severity="error"
          action={
            id ? (
              <Button color="inherit" size="small" onClick={() => loadCorrespondencia(parseInt(id))}>
                Reintentar
              </Button>
            ) : undefined
          }
        >
          {error || 'Correspondencia no encontrada'}
        </Alert>
      </Box>
    )
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, gap: 1, mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Button startIcon={<BackIcon />} onClick={() => navigate(-1)}>
            Volver
          </Button>
          <Typography variant="h4" fontWeight="bold">
            {correspondencia.folio || `Correspondencia #${correspondencia.id}`}
          </Typography>
          <Chip
            label={estadoCorrespondencia(correspondencia.estado).label}
            color={estadoCorrespondencia(correspondencia.estado).color}
          />
          {correspondencia.respondida_at && (
            <Chip
              label={`Respondida${correspondencia.respuestas?.find((r) => r.estado === 'despachada')?.folio ? ' · ' + correspondencia.respuestas.find((r) => r.estado === 'despachada')!.folio : ''}`}
              color="success"
              variant="outlined"
            />
          )}
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: { xs: 'wrap', md: 'nowrap' }, '& .MuiButton-root': { whiteSpace: 'nowrap' } }}>
          {/* Cierre del proceso: solo el Alcalde, cuando ya fue recibida por
              los destinatarios. Desarchivar reabre el proceso. */}
          {isAlcalde() && correspondencia.estado === 'completada' && (
            <Button
              variant="contained"
              color="inherit"
              sx={{ bgcolor: '#4D4D4D', color: '#fff', '&:hover': { bgcolor: '#333' } }}
              startIcon={archivoLoading ? <CircularProgress size={18} color="inherit" /> : <ArchivarIcon />}
              onClick={handleArchivar}
              disabled={archivoLoading}
            >
              Cerrar proceso
            </Button>
          )}
          {isAlcalde() && correspondencia.estado === 'archivado' && (
            <Button
              variant="outlined"
              startIcon={archivoLoading ? <CircularProgress size={18} /> : <DesarchivarIcon />}
              onClick={handleDesarchivar}
              disabled={archivoLoading}
            >
              Reabrir proceso
            </Button>
          )}
          {/* Preparar respuesta: Partes/admin siempre (post-ingreso); el Alcalde
              solo cuando ya existe la providencia (derivó o marcó recibida).
              Nunca sobre un proceso cerrado. */}
          {correspondencia.estado !== 'archivado'
            && ((isAdmin() || isOficial()) && correspondencia.estado !== 'pendiente'
            || (isAlcalde() && !!correspondencia.providencia_generada)) && (
            <Button
              variant="outlined"
              startIcon={<ReplyIcon />}
              onClick={abrirRespuesta}
            >
              Preparar respuesta
            </Button>
          )}
          {(isAdmin() || isOficial()) && isPendienteSinDerivaciones && (
            <Button
              variant="contained"
              color="warning"
              startIcon={<DerivacionIcon />}
              onClick={handleDerivarAlcalde}
            >
              Derivar a Alcalde
            </Button>
          )}
          {puedeDerivarAlcalde && (
            <Button
              /* Ya derivada: es una acción secundaria (sumar a quien faltó), no
                 el paso principal del despacho. */
              variant={correspondencia?.estado === 'derivada_alcaldia' ? 'contained' : 'outlined'}
              startIcon={<DerivacionIcon />}
              onClick={handleDerivarFuncionario}
            >
              {correspondencia?.estado === 'derivada_alcaldia'
                ? 'Derivar a Funcionario'
                : 'Derivar a otro funcionario'}
            </Button>
          )}
          {/* Incorporar funcionario: facultad de jefaturas/designados (el backend
              decide con puede_incorporar). SUMA a la bandeja sin quitársela a
              quien la gestiona; no genera providencia. */}
          {correspondencia?.puede_incorporar && (
            <Button
              variant="outlined"
              startIcon={<PersonAddIcon />}
              onClick={() => setIncorporarDialogOpen(true)}
            >
              Incorporar funcionario
            </Button>
          )}
          {isAlcalde() && correspondencia?.estado === 'derivada_alcaldia' && derivacionPendienteParaAlcalde && (
            <Button
              variant="contained"
              color="success"
              startIcon={recibirLoading ? <CircularProgress size={20} color="inherit" /> : <CheckCircleIcon />}
              onClick={handleMarcarRecibida}
              disabled={recibirLoading}
            >
              {recibirLoading ? 'Procesando...' : 'Marcar como Recibida'}
            </Button>
          )}
          {(isAdmin() || isOficial()) && correspondencia.estado === 'pendiente' && (
            <Button
              variant="contained"
              startIcon={<EditIcon />}
              onClick={() => navigate(`/correspondencia/${id}/editar`)}
            >
              Editar
            </Button>
          )}
          {isFuncionario && derivacionPendienteParaUsuario && (
            <Button
              variant="contained"
              color="success"
              startIcon={recibirLoading ? <CircularProgress size={20} color="inherit" /> : <CheckCircleIcon />}
              onClick={handleMarcarRecibida}
              disabled={recibirLoading}
            >
              {recibirLoading ? 'Procesando...' : 'Marcar como Recibida'}
            </Button>
          )}
          {/* Marcar como cumplida: aparece tras acusar recibo en una correspondencia
              con plazo. Apaga el semáforo de este funcionario (su entrega está lista). */}
          {puedoMarcarCumplida && (
            <Button
              variant="contained"
              color="success"
              startIcon={archivoPersonalLoading ? <CircularProgress size={18} color="inherit" /> : <CumplidaIcon />}
              onClick={handleMarcarCumplida}
              disabled={archivoPersonalLoading}
            >
              Marcar como cumplida
            </Button>
          )}
          {miDerivacionCumplida && (
            <Chip
              icon={<CumplidaIcon />}
              label="Cumplida"
              color="success"
              variant="outlined"
            />
          )}
          {/* Archivo PERSONAL del funcionario, pedido por quienes reciben
              derivaciones: tras acusar recibo tenían que volver a la Bandeja
              para archivar. El nombre dice "en mi bandeja" a propósito, para
              que no se confunda con "Cerrar proceso", que es del Alcalde y
              cierra el trámite para todo el municipio. */}
          {puedoArchivarMiDerivacion && (
            <Button
              variant="outlined"
              startIcon={archivoPersonalLoading ? <CircularProgress size={18} /> : <ArchivarIcon />}
              onClick={handleArchivarMiDerivacion}
              disabled={archivoPersonalLoading}
            >
              Archivar en mi bandeja
            </Button>
          )}
          {puedoDesarchivarMiDerivacion && (
            <Button
              variant="outlined"
              startIcon={archivoPersonalLoading ? <CircularProgress size={18} /> : <DesarchivarIcon />}
              onClick={handleDesarchivarMiDerivacion}
              disabled={archivoPersonalLoading}
            >
              Devolver a mi bandeja
            </Button>
          )}
        </Box>
      </Box>

      <Box sx={{ mb: 2 }}>
        <ResumenGestion correspondencia={correspondencia} variant="detalle" />
      </Box>

      {isPendienteSinDerivaciones && (isAdmin() || isOficial()) && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Esta correspondencia aún no ha sido derivada. Debe derivarla al Alcalde para continuar el flujo.
        </Alert>
      )}

      {correspondencia.estado === 'archivado' && (
        <Alert severity="info" icon={<ArchivarIcon />} sx={{ mb: 2 }}>
          <strong>Proceso completado.</strong> El Alcalde cerró esta correspondencia
          {correspondencia.archivada_at ? ` el ${format(new Date(correspondencia.archivada_at), 'dd/MM/yyyy HH:mm', { locale: es })}` : ''} y
          es de solo lectura: no admite mensajes, derivaciones ni respuestas. Solo el Alcalde puede reabrirla.
        </Alert>
      )}

      <Grid container spacing={{ xs: 2, md: 3 }}>
        {/* Información principal */}
        <Grid item xs={12} md={8}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Información General
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Número de Documento
                  </Typography>
                  <Typography>{correspondencia.numero_documento || 'Sin número'}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Remitente
                  </Typography>
                  <Typography>{correspondencia.remitente}</Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Fecha del Documento
                  </Typography>
                  <Typography>
                    {correspondencia.fecha_documento
                      ? format(new Date(correspondencia.fecha_documento), 'dd/MM/yyyy', { locale: es })
                      : 'No especificada'}
                  </Typography>
                </Grid>
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">
                    Fecha de Recibo
                  </Typography>
                  <Typography>
                    {correspondencia.fecha_recibo
                      ? format(new Date(correspondencia.fecha_recibo), 'dd/MM/yyyy', { locale: es })
                      : 'No especificada'}
                  </Typography>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary">
                    Departamento
                  </Typography>
                  <Typography>{correspondencia.departamento?.nombre || 'Sin asignar'}</Typography>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary">
                    Descripción
                  </Typography>
                  <Typography>{correspondencia.descripcion || 'Sin descripción'}</Typography>
                </Grid>
                {correspondencia.respuesta_a && (
                  <Grid item xs={12}>
                    <Typography variant="caption" color="text.secondary">
                      En respuesta a
                    </Typography>
                    <Typography>
                      <Link
                        component="button"
                        type="button"
                        onClick={() => navigate(`/correspondencia/${correspondencia.respuesta_a!.id}`)}
                        sx={{ fontWeight: 600, verticalAlign: 'baseline' }}
                      >
                        {correspondencia.respuesta_a.folio || `#${correspondencia.respuesta_a.id}`}
                      </Link>
                      {correspondencia.respuesta_a.remitente ? ` · ${correspondencia.respuesta_a.remitente}` : ''}
                    </Typography>
                  </Grid>
                )}
              </Grid>
            </CardContent>
          </Card>

          {/* Conversación: timeline unificado (derivaciones + mensajes) */}
          <Box sx={{ mt: { xs: 2, md: 3 } }}>
            <ConversacionHilo correspondenciaId={correspondencia.id} />
          </Box>
        </Grid>

        {/* Panel lateral */}
        <Grid item xs={12} md={4}>
          {/* Providencia */}
          {(providencias.length > 0 || correspondencia.providencia_generada) && (
            <Card sx={{ mb: 2 }}>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  <PdfIcon sx={{ mr: 1, verticalAlign: 'middle', color: 'success.main' }} />
                  {providencias.length > 1 ? 'Providencias' : 'Providencia'}
                </Typography>

                {/* Una por derivación firmada, con su folio y a quién derivó.
                    Fallback al PDF guardado en la correspondencia para los
                    registros antiguos, anteriores a la providencia por derivación. */}
                {providencias.length > 0 ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {providencias.map((prov) => (
                      <Button
                        key={prov.id}
                        variant="contained"
                        color="success"
                        fullWidth
                        startIcon={<PdfIcon />}
                        onClick={() => handleVerProvidenciaDerivacion(prov)}
                        sx={{ justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none' }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.2 }}>
                            {prov.folio}
                          </Typography>
                          <Typography variant="caption" sx={{ opacity: 0.85 }}>
                            {prov.usuario_destino?.nombre
                              || prov.departamento_destino?.nombre
                              || 'Sin destino'}
                          </Typography>
                        </Box>
                      </Button>
                    ))}
                  </Box>
                ) : (
                  <Button
                    variant="contained"
                    color="success"
                    fullWidth
                    startIcon={<PdfIcon />}
                    onClick={handleVerProvidencia}
                  >
                    Ver Providencia
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {/* Adjuntos */}
          <Card sx={{ mb: 2 }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant="h6">
                  <AttachIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                  Adjuntos
                </Typography>
                {(isAdmin() || isOficial()) && correspondencia.estado !== 'archivado' && (
                  <>
                    <input
                      ref={adjuntoInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rar,.jpg,.jpeg,.png"
                      multiple
                      style={{ display: 'none' }}
                      onChange={handleSubirAdjuntoFicha}
                    />
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={adjuntoSubiendo ? <CircularProgress size={16} /> : <UploadIcon />}
                      onClick={() => adjuntoInputRef.current?.click()}
                      disabled={adjuntoSubiendo}
                    >
                      Subir
                    </Button>
                  </>
                )}
              </Box>
              {/* El oficio que efectivamente salió: es la pieza principal de una
                  salida y hasta ahora no se veía aquí. Va primero, separado de
                  los adjuntos de respaldo. */}
              {correspondencia.direccion === 'salida' && correspondencia.documento_nombre && (
                <List dense>
                  <ListItem
                    disablePadding
                    secondaryAction={
                      <IconButton
                        edge="end"
                        size="small"
                        title="Descargar"
                        onClick={handleDescargarDocumentoSalida}
                      >
                        <DownloadIcon fontSize="small" />
                      </IconButton>
                    }
                  >
                    <ListItemButton onClick={handleVerDocumentoSalida}>
                      <ListItemIcon>
                        <PdfIcon color="error" />
                      </ListItemIcon>
                      <ListItemText
                        primary={correspondencia.documento_nombre}
                        secondary={
                          correspondencia.estado === 'despachada'
                            ? 'Documento despachado'
                            : 'Documento de la salida'
                        }
                        primaryTypographyProps={{ fontWeight: 500 }}
                      />
                      <ViewIcon fontSize="small" color="action" sx={{ mr: 1 }} />
                    </ListItemButton>
                  </ListItem>
                </List>
              )}

              {correspondencia.adjuntos && correspondencia.adjuntos.length > 0 ? (
                <List dense>
                  {correspondencia.adjuntos.map((adj) => (
                    <ListItem
                      key={adj.id}
                      disablePadding
                      secondaryAction={
                        <IconButton
                          edge="end"
                          size="small"
                          title="Descargar"
                          onClick={() => handleDescargarAdjunto(adj)}
                        >
                          <DownloadIcon fontSize="small" />
                        </IconButton>
                      }
                    >
                      <ListItemButton onClick={() => handleVerAdjunto(adj)}>
                        <ListItemIcon>
                          <PdfIcon color="error" />
                        </ListItemIcon>
                        <ListItemText
                          primary={adj.nombre_archivo}
                          secondary={adj.tamanio_bytes ? `${(adj.tamanio_bytes / 1024).toFixed(0)} KB` : undefined}
                        />
                        <ViewIcon fontSize="small" color="action" sx={{ mr: 1 }} />
                      </ListItemButton>
                    </ListItem>
                  ))}
                </List>
              ) : !(correspondencia.direccion === 'salida' && correspondencia.documento_nombre) ? (
                <Typography variant="body2" color="text.secondary">
                  Sin adjuntos
                  {(isAdmin() || isOficial()) && correspondencia.estado !== 'archivado'
                    && ' — usa "Subir" para agregar el documento recibido.'}
                </Typography>
              ) : null}
            </CardContent>
          </Card>

          {/* Respuestas (salidas vinculadas) */}
          {correspondencia.respuestas && correspondencia.respuestas.length > 0 && (
            <Card sx={{ mt: 3 }}>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  <ReplyIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                  Respuestas
                </Typography>
                <List dense>
                  {correspondencia.respuestas.map((r) => (
                    <ListItem
                      key={r.id}
                      disablePadding
                      sx={{ py: 0.5 }}
                      secondaryAction={
                        ((r.estado === 'reservada' || r.estado === 'devuelta') && puedeGestionarSalida(r)) ? (
                          <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                            <Button size="small" variant="outlined" onClick={() => abrirSubirRespuesta(r)}>
                              Subir PDF
                            </Button>
                            <IconButton size="small" color="error" title="Anular folio" onClick={() => setAnularTarget(r)}>
                              <CloseIcon fontSize="small" />
                            </IconButton>
                          </Box>
                        ) : r.estado === 'despachada' || r.estado === 'por_despachar' ? (
                          <IconButton size="small" title="Descargar documento" onClick={() => handleDescargarRespuesta(r)}>
                            <DownloadIcon fontSize="small" />
                          </IconButton>
                        ) : undefined
                      }
                    >
                      <ListItemText
                        primary={
                          <Link
                            component="button"
                            type="button"
                            onClick={() => navigate(`/correspondencia/${r.id}`)}
                            sx={{ fontWeight: 700, verticalAlign: 'baseline' }}
                          >
                            {r.folio}
                          </Link>
                        }
                        secondary={
                          <Chip
                            size="small"
                            label={estadoCorrespondencia(r.estado).label}
                            color={estadoCorrespondencia(r.estado).color}
                            sx={{ height: 20, fontSize: 11, mt: 0.25 }}
                          />
                        }
                      />
                    </ListItem>
                  ))}
                </List>
                <Typography variant="caption" color="text.secondary">
                  El despacho al destinatario lo realiza Oficina de Partes.
                </Typography>
              </CardContent>
            </Card>
          )}

        </Grid>
      </Grid>

      {/* Dialog: preparar respuesta (reserva número de salida vinculada) */}
      <Dialog open={respuestaOpen} onClose={() => setRespuestaOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Preparar respuesta · {correspondencia.folio || `#${correspondencia.id}`}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <Alert severity="info">
              Se reservará el número de la serie elegida. Redacta y firma el documento con ese número,
              y luego sube el PDF firmado desde el menú <strong>Salidas</strong> para su despacho.
            </Alert>
            <TextField
              select
              fullWidth
              label="Tipo de documento"
              value={respuestaForm.tipo_documento}
              onChange={(e) => {
                const tipo = e.target.value
                setRespuestaForm({ ...respuestaForm, tipo_documento: tipo })
                cargarSiguienteNumeroResp(tipo)
              }}
            >
              {Object.entries(TIPOS_DOCUMENTO_SALIDA).map(([k, v]) => (
                <MenuItem key={k} value={k}>{v}</MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              required
              type="number"
              label="Número"
              value={respuestaForm.numero}
              onChange={(e) => setRespuestaForm({ ...respuestaForm, numero: e.target.value })}
              helperText={
                respuestaFolioPreview
                  ? `Folio: ${respuestaFolioPreview}. Cero Papel aún no está integrado, indica el número manualmente.`
                  : 'Indica el número del documento (Cero Papel aún no está integrado).'
              }
              inputProps={{ min: 1 }}
            />
            <TextField
              fullWidth
              required
              label="Materia"
              value={respuestaForm.materia}
              onChange={(e) => setRespuestaForm({ ...respuestaForm, materia: e.target.value })}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRespuestaOpen(false)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={handlePrepararRespuesta}
            disabled={respuestaLoading || !respuestaForm.materia.trim() || !respuestaForm.numero}
          >
            {respuestaLoading ? <CircularProgress size={20} /> : 'Reservar número'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: anular folio reservado */}
      <Dialog open={!!anularTarget} onClose={() => setAnularTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Anular folio · {anularTarget?.folio}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2, mt: 1 }}>
            El folio quedará anulado con su motivo en acta y no se reutilizará. Si luego
            necesitas responder, se reservará un número nuevo.
          </Alert>
          <TextField
            fullWidth
            required
            multiline
            minRows={2}
            label="Motivo de la anulación"
            value={anularMotivo}
            onChange={(e) => setAnularMotivo(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAnularTarget(null)}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={handleAnularRespuesta} disabled={anularLoading || !anularMotivo.trim()}>
            {anularLoading ? <CircularProgress size={20} /> : 'Anular folio'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog: subir PDF firmado de la respuesta → cola de despacho de Partes */}
      <Dialog open={!!subirRespuesta} onClose={() => setSubirRespuesta(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Subir documento firmado · {subirRespuesta?.folio}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            {subirRespuesta?.estado === 'devuelta' && subirRespuesta?.motivo_devolucion && (
              <Alert severity="warning">Devuelta por Oficina de Partes: {subirRespuesta.motivo_devolucion}</Alert>
            )}
            <Alert severity="info">
              Al enviar, el documento queda en la cola de <strong>Oficina de Partes</strong> para su despacho al destinatario.
            </Alert>
            <ToggleButtonGroup
              size="small"
              exclusive
              color="primary"
              value={subirRespModo}
              onChange={(_, v) => { if (v) setSubirRespModo(v) }}
              sx={{ alignSelf: 'flex-start' }}
            >
              <ToggleButton value="pdf">Subir PDF externo</ToggleButton>
              <ToggleButton value="cero_papel">Documento Cero Papel</ToggleButton>
            </ToggleButtonGroup>

            {subirRespModo === 'pdf' ? (
              <>
                <input
                  ref={subirRespFileRef}
                  type="file"
                  accept=".pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => setSubirRespArchivo(e.target.files?.[0] ?? null)}
                />
                <Button variant="outlined" startIcon={<AttachIcon />} onClick={() => subirRespFileRef.current?.click()}>
                  {subirRespArchivo ? subirRespArchivo.name : 'Seleccionar PDF firmado'}
                </Button>
              </>
            ) : (
              <Autocomplete
                options={docsCeroPapel}
                loading={docsLoading}
                value={docCeroPapel}
                onChange={(_, v) => {
                  setDocCeroPapel(v)
                  // El firmante de la salida = quienes firmaron el documento (no editable).
                  setSubirRespForm((f) => ({ ...f, firmante: firmantesTexto(v) }))
                }}
                getOptionLabel={(opt) => `${opt.numero || opt.identificador} · ${opt.titulo}`}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                noOptionsText={docsLoading ? 'Cargando…' : 'No hay documentos firmados'}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Documento de Cero Papel (firmado)"
                    helperText="Solo aparecen documentos en estado firmado"
                  />
                )}
              />
            )}
            <TextField
              fullWidth
              required
              label="Destinatario externo"
              value={subirRespForm.destinatario}
              onChange={(e) => setSubirRespForm({ ...subirRespForm, destinatario: e.target.value })}
            />
            {subirRespModo === 'pdf' ? (
              <TextField
                fullWidth
                required
                label="Firmante del documento"
                value={subirRespForm.firmante}
                onChange={(e) => setSubirRespForm({ ...subirRespForm, firmante: e.target.value })}
                helperText="Nombre y cargo de quien firma el PDF"
              />
            ) : docCeroPapel ? (
              <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
                <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Firmas del documento</Typography>
                {firmasFirmadas(docCeroPapel).length > 0 ? (
                  firmasFirmadas(docCeroPapel).map((f) => (
                    <Typography key={f.id} variant="body2" sx={{ color: 'text.secondary' }}>
                      ✓ {f.usuario?.nombre || f.nombre_cargo || '—'}
                      {f.usuario?.cargo ? ` · ${f.usuario.cargo}` : ''}
                      {f.fecha_firma ? ` · ${format(new Date(f.fecha_firma), 'dd/MM/yyyy', { locale: es })}` : ''}
                    </Typography>
                  ))
                ) : (
                  <Typography variant="body2" color="text.secondary">El documento no registra firmas.</Typography>
                )}
              </Box>
            ) : null}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSubirRespuesta(null)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={handleSubirRespuesta}
            disabled={
              subirRespLoading
              || !subirRespForm.destinatario.trim()
              || (subirRespModo === 'pdf'
                ? (!subirRespArchivo || !subirRespForm.firmante.trim())
                : !docCeroPapel)
            }
          >
            {subirRespLoading ? <CircularProgress size={20} /> : 'Enviar a despacho'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog derivación */}
      <DerivacionDialog
        open={derivDialogOpen}
        onClose={() => setDerivDialogOpen(false)}
        correspondenciaId={correspondencia.id}
        prefillDepartamentoId={alcaldeInfo?.departamento_id}
        prefillUsuarioId={alcaldeInfo?.user_id}
        readOnly={derivDialogReadOnly}
        mode={derivDialogMode}
        derivacionesActuales={correspondencia.derivaciones}
        onSuccess={handleDerivacionSuccess}
      />

      <IncorporarDialog
        open={incorporarDialogOpen}
        onClose={() => setIncorporarDialogOpen(false)}
        correspondenciaId={correspondencia.id}
        derivacionesActuales={correspondencia.derivaciones}
        onSuccess={handleIncorporarSuccess}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ open: false, message: '' })}
        message={snackbar.message}
      />

      {/* Dialog visor de PDF */}
      <Dialog
        open={viewerOpen}
        onClose={handleCloseViewer}
        maxWidth="lg"
        fullWidth
        PaperProps={{ sx: { height: '90vh' } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PdfIcon color="error" />
            <Typography variant="h6" noWrap sx={{ maxWidth: 500 }}>{viewerName}</Typography>
          </Box>
          <IconButton onClick={handleCloseViewer}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          {viewerLoading ? (
            <CircularProgress />
          ) : viewerUrl ? (
            <iframe
              src={viewerUrl}
              style={{ width: '100%', height: '100%', border: 'none' }}
              title={viewerName}
            />
          ) : (
            <Typography color="error">Error al cargar el documento</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseViewer}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Modal FirmaGob para Alcalde al marcar como recibida */}
      <FirmaGobModal
        open={firmaModalOpen}
        titulo="Firmar Providencia con FirmaGob"
        descripcion="Se generará una Providencia (dirigida a Alcaldía) firmada electrónicamente. Seleccione la posición del sello e ingrese su OTP para completar la recepción."
        loading={firmaLoading}
        error={firmaError}
        pdfUrl={previewPdfUrl}
        onFirmar={handleFirmarRecepcion}
        onCancel={() => {
          setFirmaModalOpen(false)
          setFirmaError(null)
          revokePreview()
        }}
      />

      {/* Diálogo de éxito: providencia firmada */}
      <Dialog open={acuseDialogOpen} onClose={() => setAcuseDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CheckCircleIcon color="success" />
          Recepción completada
        </DialogTitle>
        <DialogContent>
          <Box sx={{ textAlign: 'center', py: 2 }}>
            <CheckCircleIcon sx={{ fontSize: 56, color: 'success.main', mb: 1 }} />
            <Typography variant="h6" gutterBottom>
              Correspondencia marcada como recibida
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Se generó y firmó la Providencia electrónicamente.
            </Typography>
            <Button
              variant="outlined"
              color="error"
              startIcon={acuseLoading ? <CircularProgress size={18} /> : <PdfIcon />}
              onClick={handleVerAcuse}
              disabled={acuseLoading}
            >
              Ver Providencia PDF
            </Button>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setAcuseDialogOpen(false)}>
            Cerrar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default CorrespondenciaDetail
