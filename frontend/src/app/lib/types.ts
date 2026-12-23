export type VehicleType = 'hatch' | 'suv' | 'sedan' | 'bike';
export type VehicleKind = 'car' | 'bike';
export type JobStatus = 'requested' | 'accepted' | 'in_progress' | 'done' | 'paid' | 'cancelled';
export type GarageStatus = 'pending' | 'approved' | 'rejected';
export type StaffRole = 'owner' | 'manager';
export type JobAction = 'accept' | 'start' | 'finish' | 'cash-paid' | 'cancel';

export interface User { id: string; name: string; email: string; phone: string; isAdmin: boolean; demo?: boolean }
export type Category = 'engine' | 'tyres' | 'brakes' | 'interior' | 'rear' | 'paint' | 'other';
export interface Service { id: string; name: string; pricePaise: number; category?: Category }
export interface Garage {
  id: string; name: string; area: string; address: string; phone: string;
  vehicleKinds: VehicleKind[]; services: Service[]; status?: GarageStatus; demo?: boolean;
  /** A new name waiting for an admin; the old one shows until then. */
  nextName?: string;
  rating?: { average: number; count: number } | null;
}
export interface ReviewGarage extends Garage { createdAt: string; owner: { name: string; email: string; phone: string } | null }
export interface Membership { id: string; name: string; status: GarageStatus; role: StaffRole }
export interface Visit { id: string; service: string; garage: string; date: string; totalPaise: number }
export interface Vehicle {
  id: string; plate: string; type: VehicleType; make: string; model: string;
  history?: Visit[]; nextServiceDue?: string | null;
}
export interface Extra { id: string; title: string; pricePaise: number; status: 'pending' | 'approved' | 'declined'; hasPhoto: boolean }
export interface JobEvent { kind: string; text?: string; at: string }
interface JobBase {
  id: string; status: JobStatus; pricePaise: number; scheduledFor: string;
  /** All booked services in words, and one by one. */
  service: string; services: { name: string; pricePaise: number }[];
  /** The service plus every approved extra. */
  totalPaise: number; extras: Extra[]; timeline: JobEvent[];
  vehicle: Omit<Vehicle, 'id' | 'history' | 'nextServiceDue'> | null;
}
export interface CustomerJob extends JobBase { rating: number | null; cancelledBy: 'garage' | 'customer' | null; cancelReason: string; garage: { id: string; name: string; area: string; phone: string } | null }
export interface GarageJob extends JobBase { walkIn: boolean; customer: { name?: string; phone?: string } }
export interface StaffMember { id: string; role: StaffRole; name: string; email: string }
