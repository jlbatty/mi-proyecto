import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private base = environment.apiUrl;

  private get userId(): string {
    return this.auth.user()?.id || '';
  }

  // ── Dashboard ──
  getDashboardStats(): Observable<any> {
    return this.http.get(`${this.base}/dashboard/stats?userId=${this.userId}`);
  }

  getRecentSales(limit = 10): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/dashboard/recent-sales?limit=${limit}&userId=${this.userId}`);
  }

  getVentasPorCategoria(): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/dashboard/ventas-por-categoria?userId=${this.userId}`);
  }

  getVentasPorMes(): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/dashboard/ventas-por-mes?userId=${this.userId}`);
  }

  // ── Paquetes ──
  getPaquetes(params?: { categoria?: string; search?: string }): Observable<any[]> {
    const query = new URLSearchParams();
    if (params?.categoria) query.set('categoria', params.categoria);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return this.http.get<any[]>(`${this.base}/paquetes${qs ? '?' + qs : ''}`);
  }

  createPaquete(data: any): Observable<any> {
    return this.http.post(`${this.base}/paquetes`, data);
  }

  updatePaquete(id: string, data: any): Observable<any> {
    return this.http.put(`${this.base}/paquetes/${id}`, data);
  }

  deletePaquete(id: string): Observable<any> {
    return this.http.delete(`${this.base}/paquetes/${id}`);
  }

  // ── Ventas ──
  getVentas(params?: { search?: string; categoria?: string; estado?: string }): Observable<any> {
    const query = new URLSearchParams();
    query.set('userId', this.userId);
    if (params?.search) query.set('search', params.search);
    if (params?.categoria) query.set('categoria', params.categoria);
    if (params?.estado) query.set('estado', params.estado);
    query.set('limit', '100');
    return this.http.get<any>(`${this.base}/ventas?${query.toString()}`);
  }

  createVenta(data: any): Observable<any> {
    return this.http.post(`${this.base}/ventas`, { ...data, userId: this.userId });
  }

  updateVenta(id: string, data: any): Observable<any> {
    return this.http.put(`${this.base}/ventas/${id}`, data);
  }

  deleteVenta(id: string): Observable<any> {
    return this.http.delete(`${this.base}/ventas/${id}`);
  }

  // ── Abonos ──
  getAbonosByVenta(ventaId: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/ventas/${ventaId}/abonos`);
  }

  createAbono(ventaId: string, data: any): Observable<any> {
    return this.http.post(`${this.base}/ventas/${ventaId}/abonos`, { ...data, userId: this.userId });
  }

  getAbonosByUser(): Observable<any[]> {
    return this.http.get<any[]>(`${this.base}/abonos?userId=${this.userId}`);
  }

  deleteAbono(abonoId: string): Observable<any> {
    return this.http.delete(`${this.base}/abonos/${abonoId}`);
  }

  // ── Seguimientos ──
  getSeguimientos(params?: { search?: string; estado?: string }): Observable<any[]> {
    const query = new URLSearchParams();
    query.set('userId', this.userId);
    if (params?.search) query.set('search', params.search);
    if (params?.estado) query.set('estado', params.estado);
    return this.http.get<any[]>(`${this.base}/seguimientos?${query.toString()}`);
  }

  updateSeguimiento(id: string, data: any): Observable<any> {
    return this.http.put(`${this.base}/seguimientos/${id}`, data);
  }

  marcarContactado(id: string): Observable<any> {
    return this.http.post(`${this.base}/seguimientos/${id}/contactado`, {});
  }

  // ── Auth ──
  register(data: { nombre: string; apellido: string; usuario: string; password: string }): Observable<any> {
    return this.http.post(`${this.base}/auth/register`, {
      nombre: data.nombre,
      apellido: data.apellido,
      usuario: data.usuario,
      'contraseña': data.password,
      perfil: 'vendedor'
    });
  }

  getAllUsers(): Observable<any[]> {
    return this.http
      .get<{ users: any[] }>(`${this.base}/users?limit=1000`)
      .pipe(map(res => res.users ?? []));
  }

  updateUser(userId: string, data: any): Observable<any> {
    return this.http.put(`${this.base}/users/${userId}`, data);
  }

  resetPassword(targetUserId: string): Observable<any> {
    return this.http.post(`${this.base}/auth/reset-password`, {
      adminUserId: this.userId,
      targetUserId
    });
  }
}
