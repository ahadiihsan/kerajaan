export type PlayerRole = 'admin' | 'player';

export interface PlayerIdentity {
  role: PlayerRole;
  kind: 'guest' | 'account';
  name: string;
  accountId?: string;
  username?: string;
}

export interface AuthSession {
  token: string;
  identity: PlayerIdentity;
}
