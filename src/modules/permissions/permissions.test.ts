import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany } = vi.hoisted(() => ({
  findMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    roleModulePermission: { findMany },
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import {
  defaultPermission,
  getRolePermissions,
} from "./permissions";

it("restricts the new financial test modules to Master by default", () => {
  for (const moduleCode of ["INVESTMENT_INCOME", "CONTRACT_IMPORTS"] as const) {
    expect(defaultPermission("MASTER", moduleCode).canView).toBe(true);
    for (const role of ["ADMIN", "MANAGER", "OPERATOR", "CLIENT"]) {
      expect(Object.values(defaultPermission(role, moduleCode)).every((value) => value === false)).toBe(true);
    }
  }
});

describe("permissões do módulo de clientes", () => {
  beforeEach(() => {
    findMany.mockReset();
    findMany.mockResolvedValue([]);
  });

  it.each(["MASTER", "ADMIN", "MANAGER"])(
    "mantém acesso completo para %s por padrão",
    (role) => {
      expect(defaultPermission(role, "CLIENTS")).toEqual({
        canView: true,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        canImport: true,
        canExport: true,
        canManage: true,
      });
    },
  );

  it("permite ao operador visualizar, criar e editar sem liberar exclusão por padrão", () => {
    expect(defaultPermission("OPERATOR", "CLIENTS")).toEqual({
      canView: true,
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("permite ao operador administrar os próprios avisos", () => {
    expect(defaultPermission("OPERATOR", "NOTICES")).toEqual({
      canView: true,
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("libera o assistente para o operador sem conceder gestão administrativa", () => {
    expect(defaultPermission("OPERATOR", "ASSISTANT")).toEqual({
      canView: true,
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("mantém o WhatsApp privado para operadores até a liberação no perfil", () => {
    expect(defaultPermission("OPERATOR", "WHATSAPP")).toEqual({
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("mantém a conferência de vendas privada para operadores até a liberação no perfil", () => {
    expect(defaultPermission("OPERATOR", "SALES_RECONCILIATION")).toEqual({
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("mantém o perfil de cliente externo sem acesso ao cadastro operacional", () => {
    expect(defaultPermission("CLIENT", "CLIENTS")).toEqual({
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });

  it("prioriza a permissão configurada para o cargo, inclusive Operador", async () => {
    findMany.mockResolvedValue([
      {
        moduleCode: "CLIENTS",
        canView: true,
        canCreate: false,
        canEdit: true,
        canDelete: false,
        canImport: false,
        canExport: false,
        canManage: false,
      },
    ]);

    const permissions = await getRolePermissions("org-1", "OPERATOR");

    expect(permissions.CLIENTS).toEqual({
      canView: true,
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canImport: false,
      canExport: false,
      canManage: false,
    });
  });
});

describe("Atividades Daily por perfil",()=>{
 beforeEach(()=>{findMany.mockReset();findMany.mockResolvedValue([]);});
 it("keeps operators blocked until explicit release and preserves management defaults",()=>{
  expect(defaultPermission("OPERATOR","DAILY_ACTIVITIES").canView).toBe(false);
  for(const role of ["MASTER","ADMIN","MANAGER"])expect(defaultPermission(role,"DAILY_ACTIVITIES").canView).toBe(true);
 });
 it("accepts a Daily grant without granting the Central de reuniões",async()=>{
  findMany.mockResolvedValue([{moduleCode:"MEETINGS",canView:false,canEdit:false},{moduleCode:"DAILY_ACTIVITIES",canView:true,canEdit:true}]);
  const permissions=await getRolePermissions("tenant","OPERATOR");expect(permissions.DAILY_ACTIVITIES.canView).toBe(true);expect(permissions.MEETINGS.canView).toBe(false);
 });
});

describe('telas novas com permissões independentes',()=>{
 beforeEach(()=>{findMany.mockReset();findMany.mockResolvedValue([]);});
 it('preserves existing task permissions until a separate panel grant is saved',async()=>{findMany.mockResolvedValue([{moduleCode:'OPERATIONS',canView:true,canEdit:false}]);const p=await getRolePermissions('org','OPERATOR');expect(p.COLLABORATORS.canView).toBe(true);expect(p.OBLIGATIONS.canView).toBe(true);expect(p.OBLIGATIONS.canEdit).toBe(false);});
 it('honors explicit revocation of a new screen without changing task access',async()=>{findMany.mockResolvedValue([{moduleCode:'OPERATIONS',canView:true,canEdit:true},{moduleCode:'OBLIGATIONS',canView:false,canEdit:false},{moduleCode:'COLLABORATORS',canView:false}]);const p=await getRolePermissions('org','OPERATOR');expect(p.OPERATIONS.canView).toBe(true);expect(p.OBLIGATIONS.canView).toBe(false);expect(p.COLLABORATORS.canView).toBe(false);});
 it('does not silently grant campaign editing to a manager or operator with settings access',async()=>{findMany.mockResolvedValue([{moduleCode:'SETTINGS',canView:true,canEdit:true,canManage:true}]);for(const role of ['MANAGER','OPERATOR','CLIENT'])expect((await getRolePermissions('org',role)).CAMPAIGNS.canView).toBe(false);expect((await getRolePermissions('org','ADMIN')).CAMPAIGNS.canView).toBe(true);});
 it('accepts an explicit campaign grant without releasing settings',async()=>{findMany.mockResolvedValue([{moduleCode:'SETTINGS',canView:false},{moduleCode:'CAMPAIGNS',canView:true,canEdit:false,canManage:false}]);const p=await getRolePermissions('org','MANAGER');expect(p.CAMPAIGNS.canView).toBe(true);expect(p.CAMPAIGNS.canEdit).toBe(false);expect(p.SETTINGS.canView).toBe(false);});
});
