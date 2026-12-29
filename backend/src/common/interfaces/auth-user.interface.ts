import { UserRole } from '../../entities/user.entity';

export interface AuthUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: UserRole;
}