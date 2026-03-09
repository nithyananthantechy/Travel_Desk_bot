import { addMinutes } from '../utils/dateUtils';
import { getPolicyValue } from './policyService';

export async function getSlaDueDate(priority: 'normal' | 'vip'): Promise<Date> {
  const minutes =
    priority === 'vip' ? await getPolicyValue('sla_vip_minutes') : await getPolicyValue('sla_normal_minutes');
  return addMinutes(new Date(), minutes);
}
