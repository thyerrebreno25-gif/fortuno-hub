import {expect,it,vi} from "vitest";
vi.mock('server-only',()=>({}));
import {defaultClientManager} from './manager-owner-server';
it('uses authenticated organization boundaries for both client and membership lookups',async()=>{const db={client:{findMany:vi.fn().mockResolvedValue([])},organizationMember:{findMany:vi.fn().mockResolvedValue([{id:'m',userId:'pedro',role:'MANAGER'}])}};expect(await defaultClientManager(db as never,'org',{id:'client',operationLeaderId:'pedro'})).toBe('pedro');expect(db.client.findMany.mock.calls[0][0].where).toEqual({organizationId:'org',active:true});expect(db.organizationMember.findMany.mock.calls[0][0].where).toEqual({organizationId:'org',role:{not:'CLIENT'}});});
