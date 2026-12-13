import type {ApplicationServices} from '../../../shared/services';
import type {StudentContext} from '../../../shared/types';
import {localEventTime} from '../../../shared/calendarTime';
import type {EventDraft} from './CalendarEventEditor';

// Releasing a dragged event is explicit approval of that placement and its
// dependent study reflow. Preview must commit before applying its proposal.
export async function saveCalendarPlacement(context:StudentContext,draft:EventDraft,api:ApplicationServices){
 const latest=await api.getStudentContext({});
 const events=(s:StudentContext)=>draft.kind==='study'?s.sessions:draft.kind==='commitment'?s.commitments:s.assessments;
 if(latest.semester.id!==context.semester.id||latest.profile.timezone!==context.profile.timezone||!draft.id||JSON.stringify(events(latest).find(e=>e.id===draft.id))!==JSON.stringify(events(context).find(e=>e.id===draft.id)))throw new Error('This event changed elsewhere. Try dragging its latest position.');
 const result=await api.editCalendarEvent({kind:draft.kind,id:draft.id,title:draft.title,courseId:draft.courseId||undefined,start:localEventTime(draft.date,draft.time,latest.profile.timezone),end:localEventTime(draft.endDate,draft.endTime,latest.profile.timezone),expectedRevision:latest.revision,confirmed:true});
 if(result.proposal?.status==='pending')await api.applyScheduleChanges({proposalId:result.proposal.id,approved:true});
}
