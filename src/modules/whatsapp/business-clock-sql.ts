import {Prisma} from "@/generated/prisma/client";
import {defaultServiceCalendar,type BusinessCalendar} from "./business-clock";
/** Defer the original nonworking arrival before applying any reset floor. Prisma timestamps are UTC. */
export function businessMinutesSql(from:Prisma.Sql,to:Prisma.Sql,calendar:BusinessCalendar=defaultServiceCalendar,floor:Prisma.Sql=Prisma.sql`NULL`){
 return Prisma.sql`(SELECT CASE WHEN clock.start_at IS NULL OR clock.end_at IS NULL THEN NULL ELSE
 GREATEST(0,EXTRACT(EPOCH FROM (clock.end_at-GREATEST(clock.floor_at,CASE
 WHEN EXTRACT(ISODOW FROM clock.start_at)<6 AND NOT(clock.start_at::date=ANY(${calendar.holidays}::date[])) THEN clock.start_at
 ELSE (SELECT day.at+${calendar.openingMinute}*interval '1 minute'
 FROM generate_series(date_trunc('day',clock.start_at),date_trunc('day',clock.start_at)+interval '370 days',interval '1 day') day(at)
 WHERE EXTRACT(ISODOW FROM day.at)<6 AND NOT(day.at::date=ANY(${calendar.holidays}::date[])) ORDER BY day.at LIMIT 1)
 END)))/60) END FROM (SELECT
 (${from})::timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo' AS start_at,
 (${to})::timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo' AS end_at,
 (${floor})::timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo' AS floor_at) clock)`;
}
