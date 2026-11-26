import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Box,
  Typography,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  Chip,
  IconButton,
  TextField,
  InputAdornment,
  CircularProgress,
  Grid,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Tooltip,
  Alert,
} from '@mui/material'
import {
  Add as AddIcon,
  Visibility as ViewIcon,
  Search as SearchIcon,
  FilterList as FilterIcon,
  Clear as ClearIcon,
  FileDownload as DownloadIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material'
import { correspondenciaAPI } from '../../api/correspondencia'
import { Correspondencia } from '../../types'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { useAuth } from '../../contexts/AuthContext'

import { ESTADO_CORRESPONDENCIA, ESTADOS_ENTRADA, estadoCorrespondencia } from '../../utils/estadoCorrespondencia'
import ResumenGestion from '../../components/correspondencia/ResumenGestion'
import EstrellaSeguimiento from '../../components/correspondencia/EstrellaSeguimiento'

const CorrespondenciaList = () => {
  const navigate = useNavigate()
  const { isAdmin, isOficial } = useAuth()
  const [correspondencias, setCorrespondencias] = useState<Correspondencia[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [total, setTotal] = useState(0)

  // Filtros
  const [search, setSearch] = useState('')
  const [estado, setEstado] = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    loadCorrespondencias()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rowsPerPage, reloadKey])

  const loadCorrespondencias = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await correspondenciaAPI.listar({
        page: page + 1,
        per_page: rowsPerPage,
        search: search || undefined,
        estado: estado || undefined,
        fecha_desde: fechaDesde || undefined,
        fecha_hasta: fechaHasta || undefined,
      })
      setCorrespondencias(response.data.data)
      setTotal(response.data.total)
    } catch (err: any) {
      // Antes el error se tragaba y quedaba la tabla con el mensaje de
      // "No hay correspondencias registradas" — la usuaria de Partes creía
      // que se habían perdido los registros cuando en realidad la petición
      // había fallado. Mostrar el error real y un botón para reintentar.
      console.error('Error cargando correspondencias:', err)
      const detalle = err?.response?.status === 429
        ? 'Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.'
        : err?.response?.data?.message || 'No se pudo cargar la lista de correspondencias.'
      setError(detalle)
    } finally {
      setLoading(false)
    }
  }

  const handleBuscar = () => {
    setPage(0)
    setReloadKey((k) => k + 1)
  }

  const handleLimpiar = () => {
    setSearch('')
    setEstado('')
    setFechaDesde('')
    setFechaHasta('')
    setPage(0)
    setReloadKey((k) => k + 1)
  }

  const hayFiltrosActivos = search || estado || fechaDesde || fechaHasta

  const [exportando, setExportando] = useState(false)
  const handleExportar = async () => {
    setExportando(true)
    try {
      const blob = await correspondenciaAPI.exportar({
        search: search || undefined,
        estado: estado || undefined,
        fecha_desde: fechaDesde || undefined,
        fecha_hasta: fechaHasta || undefined,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `libro-correspondencia-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Error exportando:', error)
    } finally {
      setExportando(false)
    }
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, gap: 1, mb: 3 }}>
        <Typography variant="h4" fontWeight="bold">
          Correspondencia
        </Typography>
        {(isAdmin() || isOficial()) && (
          <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={exportando ? <CircularProgress size={16} /> : <DownloadIcon />}
            onClick={handleExportar}
            disabled={exportando}
          >
            Exportar
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => navigate('/ingresar')}
          >
            Nueva Correspondencia
          </Button>
          </Box>
        )}
      </Box>

      {/* Panel de filtros */}
      <Card sx={{ mb: 3, p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <FilterIcon color="action" fontSize="small" />
          <Typography variant="subtitle2" color="text.secondary">
            Filtros de búsqueda
          </Typography>
        </Box>

        <Grid container spacing={2} alignItems="flex-end">
          {/* Buscador de texto */}
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              size="small"
              label="Buscar"
              placeholder="Remitente, Nº documento, descripción..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleBuscar()}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>

          {/* Estado */}
          <Grid item xs={12} sm={6} md={2}>
            <FormControl fullWidth size="small">
              <InputLabel>Estado</InputLabel>
              <Select
                value={estado}
                label="Estado"
                onChange={(e) => setEstado(e.target.value)}
              >
                <MenuItem value="">Todos</MenuItem>
                {ESTADOS_ENTRADA.map((key) => (
                  <MenuItem key={key} value={key}>{ESTADO_CORRESPONDENCIA[key].label}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {/* Fecha desde */}
          <Grid item xs={6} sm={6} md={2.5}>
            <TextField
              fullWidth
              size="small"
              label="Desde"
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>

          {/* Fecha hasta */}
          <Grid item xs={6} sm={6} md={2.5}>
            <TextField
              fullWidth
              size="small"
              label="Hasta"
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
        </Grid>

        {/* Botones de acción */}
        <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
          <Button variant="contained" size="small" onClick={handleBuscar} startIcon={<SearchIcon />}>
            Buscar
          </Button>
          {hayFiltrosActivos && (
            <Button variant="outlined" size="small" onClick={handleLimpiar} startIcon={<ClearIcon />}>
              Limpiar filtros
            </Button>
          )}
        </Box>
      </Card>

      {error && !loading && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" startIcon={<RefreshIcon />} onClick={handleBuscar}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      )}

      <Card>
        <TableContainer>
          <Table sx={{ minWidth: 750 }}>
            <TableHead>
              <TableRow>
                <TableCell>Folio</TableCell>
                <TableCell>Nº Documento</TableCell>
                <TableCell>Remitente</TableCell>
                <TableCell>Fecha Recibo</TableCell>
                <TableCell>Estado</TableCell>
                <TableCell align="center">Acciones</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                    <CircularProgress />
                  </TableCell>
                </TableRow>
              ) : correspondencias.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                    <Typography color="text.secondary">
                      {error
                        ? 'La lista no se pudo cargar.'
                        : hayFiltrosActivos
                          ? 'No se encontraron correspondencias con los filtros aplicados'
                          : 'No hay correspondencias registradas'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                correspondencias.map((item) => (
                  <TableRow
                    key={item.id}
                    hover
                    sx={item.tiene_novedades ? { bgcolor: 'action.hover', '& td': { fontWeight: 700 } } : undefined}
                  >
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {item.tiene_novedades && (
                          <Box
                            component="span"
                            title="Tiene acciones nuevas sin leer"
                            sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }}
                          />
                        )}
                        <EstrellaSeguimiento
                          correspondenciaId={item.id}
                          seguida={item.en_seguimiento}
                        />
                        <strong>{item.folio || `#${item.id}`}</strong>
                      </Box>
                    </TableCell>
                    <TableCell>{item.numero_documento || '-'}</TableCell>
                    <TableCell>{item.remitente}</TableCell>
                    <TableCell>
                      {format(new Date(item.fecha_recibo), 'dd/MM/yyyy', { locale: es })}
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, alignItems: 'flex-start' }}>
                        <Chip
                          label={estadoCorrespondencia(item.estado).label}
                          color={estadoCorrespondencia(item.estado).color}
                          size="small"
                        />
                        <ResumenGestion correspondencia={item} variant="lista" />
                      </Box>
                    </TableCell>
                    <TableCell align="center">
                      <Tooltip title="Ver correspondencia">
                        <IconButton
                          size="small"
                          onClick={() => navigate(`/correspondencia/${item.id}`)}
                        >
                          <ViewIcon />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={total}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10))
            setPage(0)
          }}
          labelRowsPerPage="Filas por página:"
          labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
        />
      </Card>
    </Box>
  )
}

export default CorrespondenciaList
