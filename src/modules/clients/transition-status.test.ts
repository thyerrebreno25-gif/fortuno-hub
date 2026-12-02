import {expect,it} from 'vitest';
import {clientTransitionStatus} from './transition-status';
it('shows Saída as soon as an offboarding is opened, while preserving its independent active flag',()=>{for(const status of ['OPEN','IN_PROGRESS','COMPLETED'])expect(clientTransitionStatus({status,projectData:{workflowType:'OFFBOARDING'}})).toBe('EXITING');});
it('shows onboarding only while the latest entry process is pending',()=>{expect(clientTransitionStatus({status:'OPEN',projectData:{workflowType:'ONBOARDING'}})).toBe('ONBOARDING');expect(clientTransitionStatus({status:'COMPLETED',projectData:{workflowType:'ONBOARDING'}})).toBeNull();expect(clientTransitionStatus(null)).toBeNull();});
