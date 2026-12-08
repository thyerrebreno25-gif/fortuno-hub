import {notFound} from 'next/navigation';
import ValidationPage from '@/modules/validation-dec08/page';
export default function Page(){if(process.env.NODE_ENV!=='development'||process.env.FORTUNO_PREVIEW!=='1')notFound();return <ValidationPage/>;}
