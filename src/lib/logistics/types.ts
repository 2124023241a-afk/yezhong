// 物流・運送ボード: 車両台帳・運行記録・運賃集計
// データは端末内（IndexedDB）にのみ保存される。

export interface LogisticsVehicle {
  id: string;
  deletedAt?: number;
  plate: string;
  type: string;
  maxLoad: string;
  createdAt: number;
}

export interface LogisticsTrip {
  id: string;
  deletedAt?: number;
  date: string;
  vehicleId: string;
  driver: string;
  client: string;
  from: string;
  to: string;
  distance: number;
  fare: number;
  fuel?: number;
  fuelLiters?: number;
  notes: string;
  createdAt: number;
}

export const VEHICLE_TYPES = ["大型トラック", "中型トラック", "小型トラック", "バン", "軽トラック", "その他"];

export interface TripSummaryRow {
  client: string;
  count: number;
  distance: number;
  fare: number;
}

export function newLogisticsId(): string {
  return "lt-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
