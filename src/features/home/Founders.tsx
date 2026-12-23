import { PublicLayout } from './PublicLayout';
import './founders.css';

type Founder = {
  name: string;
  initials: string;
  linkedIn: string;
  photo?: string;
};

const founders: Founder[] = [
  { name: 'Anthony Weinhofer', initials: 'AW', linkedIn: 'https://www.linkedin.com/in/anthonyweinhofer/' },
  { name: 'Kyle Muella', initials: 'KM', linkedIn: 'https://www.linkedin.com/in/kyle-muella/' },
  { name: 'Jasmine Montrichard', initials: 'JM', linkedIn: 'https://www.linkedin.com/in/jasminemontrichard/' },
];

export function Founders() {
  return <PublicLayout>
    <section className="founders-section" aria-labelledby="founders-title">
      <div className="site-wrap">
        <header className="founders-heading">
          <h1 id="founders-title">Meet the founders.</h1>
          <p>The team behind Motion, an academic planner for the time students actually have.</p>
        </header>
        <ul className="founders-grid">
          {founders.map(founder => <li className="founder-card" key={founder.name}>
            <div className="founder-portrait">
              {founder.photo ? <img src={founder.photo} alt="" width="320" height="224" /> : <span aria-hidden="true">{founder.initials}</span>}
            </div>
            <div className="founder-details">
              <h2>{founder.name}</h2>
              <a href={founder.linkedIn} aria-label={founder.name + ' on LinkedIn'}>LinkedIn <span aria-hidden="true">↗</span></a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>
  </PublicLayout>;
}
