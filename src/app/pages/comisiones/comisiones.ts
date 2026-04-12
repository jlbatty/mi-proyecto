import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

interface Abono {
  id: string;
  ventaId: string;
  userId: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  comisionPorcentaje: number;
  valorComisionable: number;
  comisionValor: number;
  ventaNombreCompleto: string;
  ventaPaquete: string;
  ventaCategoria: string;
  ventaMontoTotal: number;
  ventaMetodoPago?: string;
}

const BASICO = 1100000;

// Bonos con basico: MENSUALES (sobre ingreso neto del mes completo)
const BONOS_CON_BASICO = [
  { meta: 21000000, bono: 600000 },
  { meta: 27000000, bono: 1000000 },
  { meta: 32000000, bono: 1500000 },
  { meta: 42000000, bono: 2100000 },
  { meta: 52000000, bono: 3000000 },
];

// Bonos sin basico: QUINCENALES (sobre ingreso neto de la quincena)
const BONOS_SIN_BASICO = [
  { meta: 12000000, bono: 200000 },
  { meta: 15000000, bono: 350000 },
  { meta: 19000000, bono: 450000 },
  { meta: 25000000, bono: 750000 },
  { meta: 35000000, bono: 1200000 },
  { meta: 50000000, bono: 2000000 },
];

interface Quincena {
  id: string;
  label: string;
  desde: string;
  hasta: string;
  tipo: '1ra_quincena' | '2da_quincena';
}

@Component({
  selector: 'app-comisiones',
  templateUrl: './comisiones.html',
  styleUrl: './comisiones.scss'
})
export class Comisiones implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  tipoComision = computed(() => this.auth.user()?.tipoContrato || 'sin_basico');

  modoVista = signal<'quincena' | 'calendario'>('quincena');

  // --- Modo Quincena ---
  quincenas: Quincena[] = this.buildQuincenas();
  quincenaSeleccionada = signal(this.getDefaultQuincena());
  fechaDesde = signal('');
  fechaHasta = signal('');
  allAbonos = signal<Abono[]>([]);
  loading = signal(false);

  // --- Modo Calendario ---
  fechaCalDesde = signal('');
  fechaCalHasta = signal('');

  quincenaActual = computed(() => {
    const id = this.quincenaSeleccionada();
    return this.quincenas.find(q => q.id === id) || this.quincenas[0];
  });

  periodoLabel = computed(() => this.quincenaActual().label);
  tipoPeriodo = computed(() => this.quincenaActual().tipo);

  fechaEfectivaDesde = computed(() => {
    const extra = this.fechaDesde();
    const q = this.quincenaActual();
    return (extra && extra > q.desde) ? extra : q.desde;
  });

  fechaEfectivaHasta = computed(() => {
    const extra = this.fechaHasta();
    const q = this.quincenaActual();
    return (extra && extra < q.hasta) ? extra : q.hasta;
  });

  basicoProporcional = computed(() => {
    if (this.tipoComision() !== 'con_basico') return 0;
    return Math.round(BASICO / 2);
  });

  aplicaBono = computed(() => {
    const tipo = this.tipoComision();
    if (tipo === 'sin_basico') return true;
    return this.tipoPeriodo() === '2da_quincena';
  });

  // Abonos filtrados por la quincena seleccionada
  abonosFiltrados = computed(() => {
    const desde = this.fechaEfectivaDesde();
    const hasta = this.fechaEfectivaHasta();
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= desde && a.fecha <= hasta;
    });
  });

  // Para bonos con_basico: abonos del mes completo
  abonosMesCompleto = computed(() => {
    const q = this.quincenaActual();
    const parts = q.id.split('-');
    const year = parts[0];
    const month = parts[1];
    const mesDesde = `${year}-${month}-01`;
    const ultimoDia = new Date(parseInt(year), parseInt(month), 0).getDate();
    const mesHasta = `${year}-${month}-${String(ultimoDia).padStart(2, '0')}`;

    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= mesDesde && a.fecha <= mesHasta;
    });
  });

  // Abonos agrupados por venta
  abonosAgrupados = computed(() => {
    const map = new Map<string, { venta: { id: string; nombre: string; paquete: string; categoria: string; monto: number }; abonos: Abono[] }>();
    for (const a of this.abonosFiltrados()) {
      if (!map.has(a.ventaId)) {
        map.set(a.ventaId, {
          venta: { id: a.ventaId, nombre: a.ventaNombreCompleto, paquete: a.ventaPaquete, categoria: a.ventaCategoria, monto: a.ventaMontoTotal },
          abonos: []
        });
      }
      map.get(a.ventaId)!.abonos.push(a);
    }
    return Array.from(map.values());
  });

  // Calendario agrupados
  abonosCalAgrupados = computed(() => {
    const map = new Map<string, { venta: { id: string; nombre: string; paquete: string; categoria: string; monto: number }; abonos: Abono[] }>();
    for (const a of this.abonosCalendario()) {
      if (!map.has(a.ventaId)) {
        map.set(a.ventaId, {
          venta: { id: a.ventaId, nombre: a.ventaNombreCompleto, paquete: a.ventaPaquete, categoria: a.ventaCategoria, monto: a.ventaMontoTotal },
          abonos: []
        });
      }
      map.get(a.ventaId)!.abonos.push(a);
    }
    return Array.from(map.values());
  });

  // Totales de la quincena
  totalIngresos = computed(() => this.abonosFiltrados().reduce((s, a) => s + a.monto, 0));
  totalComisiones = computed(() => this.abonosFiltrados().reduce((s, a) => s + a.comisionValor, 0));
  totalPago = computed(() => this.basicoProporcional() + this.totalComisiones());
  cantidadAbonos = computed(() => this.abonosFiltrados().length);

  // Ingreso para calculo de bonos
  ingresoParaBono = computed(() => {
    const tipo = this.tipoComision();
    if (tipo === 'con_basico') {
      return this.abonosMesCompleto().reduce((s, a) => s + a.monto, 0);
    }
    return this.totalIngresos();
  });

  bonoGanado = computed(() => {
    const tipo = this.tipoComision();
    const ingreso = this.ingresoParaBono();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    let bono = 0;
    for (const nivel of tabla) {
      if (ingreso >= nivel.meta) bono = nivel.bono;
    }
    return bono;
  });

  bonoMetaActual = computed(() => {
    const tipo = this.tipoComision();
    const ingreso = this.ingresoParaBono();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    let metaAlcanzada = '';
    for (const nivel of tabla) {
      if (ingreso >= nivel.meta) metaAlcanzada = `$${nivel.meta.toLocaleString('es-ES')}`;
    }
    return metaAlcanzada;
  });

  bonoSiguienteMeta = computed(() => {
    const tipo = this.tipoComision();
    const ingreso = this.ingresoParaBono();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    for (const nivel of tabla) {
      if (ingreso < nivel.meta) {
        return { meta: nivel.meta, bono: nivel.bono, falta: nivel.meta - ingreso };
      }
    }
    return null;
  });

  bonosTabla = computed(() => {
    return this.tipoComision() === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
  });

  bonoTipoLabel = computed(() => {
    return this.tipoComision() === 'con_basico' ? 'Mensual' : 'Quincenal';
  });

  bonoProgreso = computed(() => {
    const sig = this.bonoSiguienteMeta();
    if (!sig) return 100;
    const tipo = this.tipoComision();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    const ingreso = this.ingresoParaBono();
    const idx = tabla.findIndex(b => b.meta === sig.meta);
    const metaAnterior = idx > 0 ? tabla[idx - 1].meta : 0;
    const rango = sig.meta - metaAnterior;
    const avance = ingreso - metaAnterior;
    return Math.max(0, Math.min(100, Math.round((avance / rango) * 100)));
  });

  bonoEfectivo = computed(() => {
    return this.aplicaBono() ? this.bonoGanado() : 0;
  });

  totalPagoConBono = computed(() => {
    return this.totalPago() + this.bonoEfectivo();
  });

  // --- Modo Calendario ---
  abonosCalendario = computed(() => {
    const desde = this.fechaCalDesde();
    const hasta = this.fechaCalHasta();
    if (!desde || !hasta) return [];
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= desde && a.fecha <= hasta;
    });
  });

  calDiasSeleccionados = computed(() => {
    const desde = this.fechaCalDesde();
    const hasta = this.fechaCalHasta();
    if (!desde || !hasta) return 0;
    const d1 = new Date(desde + 'T12:00:00');
    const d2 = new Date(hasta + 'T12:00:00');
    return Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  });

  calBasicoProporcional = computed(() => {
    if (this.tipoComision() !== 'con_basico') return 0;
    const dias = this.calDiasSeleccionados();
    return Math.round((BASICO / 30) * dias);
  });

  calTotalAbonos = computed(() => this.abonosCalendario().length);
  calTotalMonto = computed(() => this.abonosCalendario().reduce((s, a) => s + a.monto, 0));
  calTotalComisiones = computed(() => this.abonosCalendario().reduce((s, a) => s + a.comisionValor, 0));

  calAplicaBono = computed(() => {
    const tipo = this.tipoComision();
    if (tipo === 'sin_basico') return true;
    const hasta = this.fechaCalHasta();
    if (!hasta) return false;
    const dia = parseInt(hasta.split('-')[2], 10);
    return dia >= 16;
  });

  calAbonosMesCompleto = computed(() => {
    const hasta = this.fechaCalHasta();
    if (!hasta) return [];
    const parts = hasta.split('-');
    const year = parts[0];
    const month = parts[1];
    const mesDesde = `${year}-${month}-01`;
    const ultimoDia = new Date(parseInt(year), parseInt(month), 0).getDate();
    const mesHasta = `${year}-${month}-${String(ultimoDia).padStart(2, '0')}`;
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= mesDesde && a.fecha <= mesHasta;
    });
  });

  calIngresoParaBono = computed(() => {
    if (this.tipoComision() === 'con_basico') {
      return this.calAbonosMesCompleto().reduce((s, a) => s + a.monto, 0);
    }
    return this.calTotalMonto();
  });

  calBonoGanado = computed(() => {
    const tipo = this.tipoComision();
    const ingreso = this.calIngresoParaBono();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    let bono = 0;
    for (const nivel of tabla) {
      if (ingreso >= nivel.meta) bono = nivel.bono;
    }
    return bono;
  });

  calBonoEfectivo = computed(() => {
    return this.calAplicaBono() ? this.calBonoGanado() : 0;
  });

  calBonoSiguienteMeta = computed(() => {
    const tipo = this.tipoComision();
    const ingreso = this.calIngresoParaBono();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    for (const nivel of tabla) {
      if (ingreso < nivel.meta) {
        return { meta: nivel.meta, bono: nivel.bono, falta: nivel.meta - ingreso };
      }
    }
    return null;
  });

  calBonoProgreso = computed(() => {
    const sig = this.calBonoSiguienteMeta();
    if (!sig) return 100;
    const tipo = this.tipoComision();
    const tabla = tipo === 'con_basico' ? BONOS_CON_BASICO : BONOS_SIN_BASICO;
    const ingreso = this.calIngresoParaBono();
    const idx = tabla.findIndex(b => b.meta === sig.meta);
    const metaAnterior = idx > 0 ? tabla[idx - 1].meta : 0;
    const rango = sig.meta - metaAnterior;
    const avance = ingreso - metaAnterior;
    return Math.max(0, Math.min(100, Math.round((avance / rango) * 100)));
  });

  calPorCategoria = computed(() => {
    const map = new Map<string, { cantidad: number; monto: number }>();
    for (const a of this.abonosCalendario()) {
      const entry = map.get(a.ventaCategoria) || { cantidad: 0, monto: 0 };
      entry.cantidad++;
      entry.monto += a.monto;
      map.set(a.ventaCategoria, entry);
    }
    return Array.from(map.entries()).map(([cat, data]) => ({ categoria: cat, ...data }));
  });

  calPorMetodo = computed(() => {
    const map = new Map<string, { cantidad: number; monto: number }>();
    for (const a of this.abonosCalendario()) {
      const entry = map.get(a.metodoPago) || { cantidad: 0, monto: 0 };
      entry.cantidad++;
      entry.monto += a.monto;
      map.set(a.metodoPago, entry);
    }
    return Array.from(map.entries()).map(([metodo, data]) => ({ metodo, ...data }));
  });

  // Alertas
  showAlert = signal(false);
  alertMessage = signal('');
  alertType = signal<'success' | 'error'>('success');

  private showSuccessAlert(message: string) {
    this.alertMessage.set(message);
    this.alertType.set('success');
    this.showAlert.set(true);
    setTimeout(() => this.showAlert.set(false), 3000);
  }

  private showErrorAlert(message: string) {
    this.alertMessage.set(message);
    this.alertType.set('error');
    this.showAlert.set(true);
    setTimeout(() => this.showAlert.set(false), 4000);
  }

  deleteAbono(abono: Abono) {
    this.api.deleteAbono(abono.id).subscribe({
      next: () => {
        this.showSuccessAlert('Abono eliminado');
        this.loadAbonos();
      },
      error: () => this.showErrorAlert('Error al eliminar el abono')
    });
  }

  ngOnInit() {
    this.loadAbonos();
  }

  private loadAbonos() {
    this.loading.set(true);
    this.api.getAbonosByUser().subscribe({
      next: (abonos) => {
        this.allAbonos.set(abonos || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  onQuincenaChange(event: Event) {
    this.quincenaSeleccionada.set((event.target as HTMLSelectElement).value);
    this.fechaDesde.set('');
    this.fechaHasta.set('');
  }

  setModo(modo: 'quincena' | 'calendario') {
    this.modoVista.set(modo);
  }

  private buildQuincenas(): Quincena[] {
    const quincenas: Quincena[] = [];
    const now = new Date();
    const currentDay = now.getDate();
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    for (let i = 0; i < 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const mm = String(month + 1).padStart(2, '0');
      const ultimoDia = new Date(year, month + 1, 0).getDate();
      const mesLabel = meses[month];

      // Para el mes actual, poner primero la quincena en la que estamos
      if (i === 0 && currentDay <= 15) {
        quincenas.push({
          id: `${year}-${mm}-q1`,
          label: `${mesLabel} ${year} (1ra quincena: 1-15)`,
          desde: `${year}-${mm}-01`,
          hasta: `${year}-${mm}-15`,
          tipo: '1ra_quincena'
        });
        quincenas.push({
          id: `${year}-${mm}-q2`,
          label: `${mesLabel} ${year} (2da quincena: 16-${ultimoDia})`,
          desde: `${year}-${mm}-16`,
          hasta: `${year}-${mm}-${ultimoDia}`,
          tipo: '2da_quincena'
        });
      } else {
        quincenas.push({
          id: `${year}-${mm}-q2`,
          label: `${mesLabel} ${year} (2da quincena: 16-${ultimoDia})`,
          desde: `${year}-${mm}-16`,
          hasta: `${year}-${mm}-${ultimoDia}`,
          tipo: '2da_quincena'
        });
        quincenas.push({
          id: `${year}-${mm}-q1`,
          label: `${mesLabel} ${year} (1ra quincena: 1-15)`,
          desde: `${year}-${mm}-01`,
          hasta: `${year}-${mm}-15`,
          tipo: '1ra_quincena'
        });
      }
    }
    return quincenas;
  }

  private getDefaultQuincena(): string {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const day = now.getDate();
    const year = now.getFullYear();
    if (day <= 15) return `${year}-${mm}-q1`;
    return `${year}-${mm}-q2`;
  }

  getCategoryClass(cat: string): string {
    const map: Record<string, string> = {
      'Nutraceuticos': 'cat-nutra',
      'Fisioterapia': 'cat-fisio',
      'Nutricion': 'cat-nutri',
      'Sueroterapia': 'cat-suero'
    };
    return map[cat] || '';
  }

  getMetodoClass(metodo: string): string {
    const map: Record<string, string> = {
      'TC': 'metodo-tc',
      'TD': 'metodo-td',
      'Efectivo': 'metodo-efectivo',
      'Plataformas': 'metodo-plataformas'
    };
    return map[metodo] || '';
  }

  calcTotalPagado(grupo: { abonos: Abono[] }): number {
    return grupo.abonos.reduce((s, a) => s + a.monto, 0);
  }

  esVentaPlataformas(grupo: { abonos: Abono[] }): boolean {
    // El método de pago de la VENTA determina si aplica el 10%
    const metodoVenta = grupo.abonos[0]?.ventaMetodoPago;
    if (metodoVenta) return metodoVenta === 'Plataformas';
    // Fallback para abonos viejos sin ventaMetodoPago
    return grupo.abonos.some(a => a.metodoPago === 'Plataformas');
  }

  calcDescuentoPlataformas(grupo: { abonos: Abono[] }): number {
    if (!this.esVentaPlataformas(grupo)) return 0;
    // 10% del total pagado si la venta fue por Plataformas
    return Math.round(this.calcTotalPagado(grupo) * 0.10);
  }

  calcGastosLegales(grupo: { abonos: Abono[] }): number {
    const totalPagado = this.calcTotalPagado(grupo);
    return totalPagado > 500000 ? 200000 : 0;
  }

  calcBaseComisionable(grupo: { venta: { monto: number }; abonos: Abono[] }): number {
    const totalPagado = this.calcTotalPagado(grupo);
    const descPlataformas = this.calcDescuentoPlataformas(grupo);
    const gastosLegales = this.calcGastosLegales(grupo);
    return Math.max(0, totalPagado - descPlataformas - gastosLegales);
  }

  calcComisionEstimada(grupo: { venta: { monto: number }; abonos: Abono[] }): number {
    const base = this.calcBaseComisionable(grupo);
    const pct = grupo.abonos[0]?.comisionPorcentaje || 0;
    return Math.round(base * pct);
  }

  formatPct(val: number): string {
    return (val * 100).toFixed(0) + '%';
  }
}
