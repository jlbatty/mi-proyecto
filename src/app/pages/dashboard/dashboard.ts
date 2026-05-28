import { Component, OnInit, viewChild, ElementRef, afterNextRender, inject, signal, computed, effect } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatCard } from '../../components/stat-card/stat-card';
import { Chart, registerables } from 'chart.js';
import { ApiService } from '../../services/api.service';

Chart.register(...registerables);

interface Venta {
  id: string;
  nombreCompleto: string;
  paquete: string;
  categoria: string;
  monto: number;
  metodoPago: string;
  abono: number;
  pendiente: number;
  fecha: string;
  estado: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [StatCard, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {
  private api = inject(ApiService);

  salesChart = viewChild<ElementRef>('salesChart');

  periodoSeleccionado = signal<'semana' | 'mes' | 'trimestre' | 'ano'>('mes');
  allVentas = signal<Venta[]>([]);
  loading = signal(false);

  private ventasPorMes: any[] = [];
  private chartsReady = false;
  private dataReady = false;
  private salesChartInstance: Chart | null = null;

  // Fechas de corte segun periodo
  private fechaCorte = computed(() => {
    const now = new Date();
    const periodo = this.periodoSeleccionado();
    let desde: Date;

    if (periodo === 'semana') {
      desde = new Date(now);
      desde.setDate(now.getDate() - 7);
    } else if (periodo === 'mes') {
      desde = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (periodo === 'trimestre') {
      desde = new Date(now);
      desde.setMonth(now.getMonth() - 3);
    } else {
      desde = new Date(now.getFullYear(), 0, 1);
    }

    const desdeStr = desde.toISOString().split('T')[0];
    const hastaStr = now.toISOString().split('T')[0];
    return { desde: desdeStr, hasta: hastaStr };
  });

  ventasFiltradas = computed(() => {
    const { desde, hasta } = this.fechaCorte();
    return this.allVentas().filter(v => {
      if (!v.fecha) return false;
      return v.fecha >= desde && v.fecha <= hasta;
    });
  });

  stats = computed(() => {
    const ventas = this.ventasFiltradas();
    const totalMonto = ventas.reduce((s, v) => s + v.abono, 0);
    const count = ventas.length;
    const ticketPromedio = count > 0 ? Math.round(totalMonto / count) : 0;

    // Ventas de hoy
    const hoy = new Date().toISOString().split('T')[0];
    const ventasHoy = ventas.filter(v => v.fecha === hoy);
    const totalHoy = ventasHoy.reduce((s, v) => s + v.abono, 0);

    // Ventas de la semana
    const hace7 = new Date();
    hace7.setDate(hace7.getDate() - 7);
    const hace7Str = hace7.toISOString().split('T')[0];
    const ventasSemana = ventas.filter(v => v.fecha >= hace7Str);
    const totalSemana = ventasSemana.reduce((s, v) => s + v.abono, 0);

    return [
      { label: 'Ventas Hoy', value: totalHoy, prefix: '$', subtitle: `${ventasHoy.length} transacciones`, trend: 0, progress: 0, color: 'var(--color-primary)' },
      { label: 'Ventas Semana', value: totalSemana, prefix: '$', subtitle: `${ventasSemana.length} transacciones`, trend: 0, progress: 0, color: 'var(--color-secondary)' },
      { label: 'Total Periodo', value: totalMonto, prefix: '$', subtitle: `${count} transacciones`, trend: 0, progress: 0, color: 'var(--color-sage)' },
      { label: 'Ticket Promedio', value: ticketPromedio, prefix: '$', subtitle: 'por transaccion', trend: 0, progress: 0, color: 'var(--color-fisioterapia)' },
    ];
  });

  recentSales = computed(() => {
    return this.ventasFiltradas()
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(0, 8)
      .map(s => ({
        ...s,
        cliente: s.nombreCompleto,
        fecha: this.formatDate(s.fecha),
      }));
  });

  ventasPorMetodo = computed(() => {
    const map = new Map<string, number>();
    for (const v of this.ventasFiltradas()) {
      map.set(v.metodoPago, (map.get(v.metodoPago) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([metodo, cantidad]) => ({ metodo, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad);
  });

  ventasPorVolumen = computed(() => {
    const map = new Map<number, number>();
    for (const v of this.ventasFiltradas()) {
      map.set(v.monto, (map.get(v.monto) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([monto, cantidad]) => ({ monto, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad || b.monto - a.monto);
  });

  constructor() {
    afterNextRender(() => {
      this.chartsReady = true;
      if (this.dataReady) this.initCharts();
    });
  }

  ngOnInit() {
    this.loadData();
  }

  onPeriodoChange(event: Event) {
    this.periodoSeleccionado.set((event.target as HTMLSelectElement).value as any);
  }

  private loadData() {
    this.loading.set(true);

    this.api.getVentas({}).subscribe((res: any) => {
      this.allVentas.set(res.ventas || []);
      this.loading.set(false);
    });

    this.api.getVentasPorMes().subscribe(data => {
      this.ventasPorMes = data;
      this.dataReady = true;
      if (this.chartsReady) this.initCharts();
    });
  }

  private formatDate(dateStr: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  getCategoryClass(cat: string): string {
    const map: Record<string, string> = {
      'Nutraceuticos': 'cat-nutra',
      'Nutricion': 'cat-nutri',
      'Detox Ionico': 'cat-detox'
    };
    return map[cat] || '';
  }

  getStatusClass(estado: string): string {
    return estado === 'completada' ? 'status-completed' : 'status-pending';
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

  private initCharts() {
    this.createSalesChart();
  }

  private createSalesChart() {
    const el = this.salesChart();
    if (!el) return;
    const ctx = el.nativeElement.getContext('2d');

    const gradient = ctx.createLinearGradient(0, 0, 0, 250);
    gradient.addColorStop(0, 'rgba(212, 165, 116, 0.28)');
    gradient.addColorStop(1, 'rgba(212, 165, 116, 0.02)');

    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const currentYear = new Date().getFullYear();
    const dataByMonth = new Array(12).fill(0);

    this.ventasPorMes.forEach(item => {
      const [year, month] = item.mes.split('-');
      if (Number(year) === currentYear) {
        dataByMonth[Number(month) - 1] = item.ingresos;
      }
    });

    new Chart(ctx, {
      type: 'line',
      data: {
        labels: meses,
        datasets: [{
          label: `Ventas ${currentYear}`,
          data: dataByMonth,
          borderColor: '#D4A574',
          backgroundColor: gradient,
          fill: true,
          tension: 0.4,
          borderWidth: 2.5,
          pointBackgroundColor: '#D4A574',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 7,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              font: { family: "'DM Sans'", size: 12 },
              color: '#6B5D52',
              usePointStyle: true,
              pointStyleWidth: 8,
              padding: 20,
            }
          },
          tooltip: {
            backgroundColor: '#2C1810',
            titleFont: { family: "'DM Sans'", size: 13 },
            bodyFont: { family: "'DM Sans'", size: 12 },
            padding: 12,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: $${(ctx.parsed.y ?? 0).toLocaleString('es-ES')}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: { family: "'DM Sans'", size: 11 },
              color: '#9B8E83'
            }
          },
          y: {
            grid: { color: 'rgba(228, 221, 211, 0.5)' },
            ticks: {
              font: { family: "'DM Sans'", size: 11 },
              color: '#9B8E83',
              callback: (v) => `$${Number(v) / 1000}k`
            }
          }
        },
        interaction: {
          intersect: false,
          mode: 'index'
        }
      }
    });
  }

}
