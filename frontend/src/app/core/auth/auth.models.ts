export type Role = 'CUSTOMER' | 'STAFF' | 'PRODUCER' | 'ADMIN';

export const ROLES: readonly Role[] = ['CUSTOMER', 'STAFF', 'PRODUCER', 'ADMIN'];

export const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: 'Cliente',
  STAFF: 'Personal de puerta',
  PRODUCER: 'Productor',
  ADMIN: 'Administrador',
};

/** Authority names, as the backend reports them in /api/me. */
export type Permission =
  | 'event:read'
  | 'order:create'
  | 'ticket:read:own'
  | 'account:manage:own'
  | 'ticket:validate'
  | 'event:create'
  | 'event:update:own'
  | 'performance:manage:own'
  | 'price:manage:own'
  | 'report:read:own'
  | 'order:read:own'
  | 'order:resend:own'
  | 'venue:read'
  | 'venue:manage'
  | 'user:manage'
  | 'role:assign'
  | 'order:refund'
  | 'report:read:all'
  | 'queue:manage'
  | 'home:curate'
  | 'payment:connect:own'
  | 'audit:read';

export interface Organization {
  id: string;
  name: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  /** Buying needs a verified e-mail. */
  emailVerified: boolean;
  roles: Role[];
  permissions: Permission[];
  organizations: Organization[];
}

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  displayName: string;
}

export interface AccessToken {
  accessToken: string;
  /** Seconds until it expires. */
  expiresIn: number;
}

export interface AuthProviders {
  google: boolean;
}
