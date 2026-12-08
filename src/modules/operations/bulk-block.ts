import {z} from 'zod';
export const bulkBlockInput=z.object({reason:z.string().trim().min(5,'Descreva o impedimento com pelo menos 5 caracteres.').max(2000),activities:z.array(z.object({id:z.string().min(1).max(100),updatedAt:z.string().datetime()})).min(1).max(1500).refine(rows=>new Set(rows.map(row=>row.id)).size===rows.length,'Seleção duplicada.')});
