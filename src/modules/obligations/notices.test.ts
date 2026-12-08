import {expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
const m=vi.hoisted(()=>({authors:vi.fn(),read:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{organizationMember:{findMany:m.authors}}}));
vi.mock('./server',()=>({readObligations:m.read}));
import {processObligationNotices} from './notices';
it('does not generate retroactive notices or query portfolios before January 2027',async()=>{await processObligationNotices(new Date('2026-12-31T18:00:00-03:00'));expect(m.authors).not.toHaveBeenCalled();expect(m.read).not.toHaveBeenCalled();});
