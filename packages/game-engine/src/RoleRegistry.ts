import {
  type RoleDefinition,
  Role,
  Team,
  RoleCategory,
  Edition,
  ROLE_CATALOG,
} from '@warewolf-party/shared';

export class RoleRegistry {
  private roles: Map<Role, RoleDefinition>;

  constructor() {
    this.roles = new Map();
    for (const def of ROLE_CATALOG) {
      this.roles.set(def.role, def);
    }
  }

  get(role: Role): RoleDefinition | undefined {
    return this.roles.get(role);
  }

  getAll(): RoleDefinition[] {
    return Array.from(this.roles.values());
  }

  getByEdition(edition: Edition): RoleDefinition[] {
    if (edition === Edition.EXTENDED) {
      return this.getAll();
    }
    return this.getAll().filter((r) => r.edition === edition);
  }

  getByTeam(team: Team): RoleDefinition[] {
    return this.getAll().filter((r) => r.team === team);
  }

  getByCategory(category: RoleCategory): RoleDefinition[] {
    return this.getAll().filter((r) => r.category === category);
  }

  getNightOrder(role: Role): number {
    return this.get(role)?.nightOrder ?? 0;
  }
}
