import { PublicLayout } from './PublicLayout';
import { SampleWeek } from './SampleWeek';

const questions = [
  { question: 'Who is Motion for?', answer: 'Motion is an academic planner for university and college students balancing courses, studying, work, and commitments.' },
  { question: 'Can I check dates before they go on my calendar?', answer: 'Yes. Review the dates Motion pulls from a searchable PDF syllabus and check them against the original text. You choose which items to save.' },
  { question: 'What happens if I miss a study session?', answer: 'Report it in the planner. Motion can suggest where to fit the remaining work around your commitments. You review larger schedule changes before they’re applied.' },
  { question: 'How do I access the planner?', answer: 'The public preview is open to everyone. Use Log in if you already have access to the private planner.' },
];

function Workflow() {
  return <section id="how-it-works" className="site-section site-wrap" aria-labelledby="workflow-title">
    <div className="section-heading">
      <h2 id="workflow-title">From syllabus to study plan.</h2>
      <p>See how Motion helps you prepare for a Thursday biology midterm.</p>
    </div>
    <ol className="workflow">
      <li>
        <div className="workflow-example source-example">
          <div className="example-row"><span>Biology syllabus</span><span className="badge">PDF</span></div>
          <div className="source-record"><strong>Biology midterm</strong><span>Thu, Nov 19 · 1:00 PM</span></div>
          <div className="example-note"><span aria-hidden="true">✓</span> Date reviewed</div>
        </div>
        <h3>Review what’s due</h3>
        <p>Upload a syllabus and check the suggested dates against the original before saving them.</p>
      </li>
      <li>
        <div className="workflow-example plan-example">
          <div className="example-row"><span>Tuesday, November 17</span></div>
          <div className="mini-event event-class"><span>Biology lecture</span><small>10:00 AM</small></div>
          <div className="mini-event event-study"><span>Study for biology</span><small>4:00 PM</small></div>
        </div>
        <h3>Find time that fits</h3>
        <p>See classes, shifts, deadlines, and study sessions together so you can plan around the time you have.</p>
      </li>
      <li>
        <div className="workflow-example adjust-example">
          <div className="example-row"><span>Study for biology</span><span className="badge">Suggested</span></div>
          <div className="change-from">Missed Tuesday at 4:00 PM</div>
          <div className="change-to"><span aria-hidden="true">↳</span> Wednesday at 12:30 PM</div>
        </div>
        <h3>Adjust when life happens</h3>
        <p>Miss a session? Report it and review where Motion suggests fitting the remaining work.</p>
      </li>
    </ol>
  </section>;
}

export function Home() {
  return <PublicLayout onHome>
    <section className="site-hero">
      <div className="site-wrap hero-grid">
        <div className="hero-copy">
          <p className="site-kicker">The adaptive academic planner</p>
          <h1>Plan the semester <em>you actually have.</em></h1>
          <p className="hero-description">See what’s due and find time to study around classes, work, and everything else.</p>
          <a className="site-button site-button-primary" href="#sample-week">Try the calendar <span aria-hidden="true">↓</span></a>
        </div>
        <SampleWeek />
      </div>
    </section>

    <Workflow />

    <section id="features" className="feature-section" aria-labelledby="features-title">
      <div className="site-wrap feature-grid">
        <header>
          <h2 id="features-title">Know what to work on next.</h2>
          <p>See the deadlines, time, and progress behind your study plan in one place.</p>
        </header>
        <dl>
          <div><dt>Courses and deadlines</dt><dd>Keep assignments, exams, and course documents together. See upcoming work across the semester.</dd></div>
          <div><dt>Your calendar and study plan</dt><dd>Plan study sessions around your available time and protect the commitments already on your calendar.</dd></div>
          <div><dt>Study progress and adjustments</dt><dd>Log what you accomplished and review schedule suggestions when your workload changes.</dd></div>
        </dl>
      </div>
    </section>

    <section id="faq" className="site-section site-wrap faq-grid" aria-labelledby="faq-title">
      <h2 id="faq-title">Questions about Motion</h2>
      <div>
        {questions.map(({ question, answer }) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>
  </PublicLayout>;
}
