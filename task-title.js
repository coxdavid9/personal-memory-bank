'use strict';
module.exports=function taskTitle({prompt='',daily,kind}){
 if(daily||prompt.startsWith('What are my top three priorities today? Use live calendar'))return 'Morning briefing';
 if(kind==='desktop')return 'Open '+({calculator:'Calculator',notes:'Notepad',clearcfo:'ClearCFO',jarvis:'Jarvis'}[prompt]||'home app');
 if(/\b(emails?|inbox|mailbox|yahoo)\b/i.test(prompt))return /draft/i.test(prompt)?'Email draft':'Yahoo inbox review';
 if(/excel|spreadsheet|workbook/i.test(prompt))return 'Spreadsheet request';
 if(/calendar|appointments?|agenda/i.test(prompt))return 'Calendar review';
 if(/clearcfo/i.test(prompt))return 'ClearCFO review';
 if(/clear roots/i.test(prompt))return 'Clear Roots review';
 if(/github|deploy|pull request/i.test(prompt))return 'Development update';
 if(/priorit|briefing/i.test(prompt))return 'Priority review';
 if(/research|find |look up/i.test(prompt))return 'Research request';
 return 'Jarvis request';
};