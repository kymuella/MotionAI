import { PublicLayout } from './PublicLayout';
import anthony from './portraits/anthony-weinhofer.png';
import kyle from './portraits/kyle-muella.jpg';
import jasmine from './portraits/jasmine-montrichard.png';
import './founders.css';

type Founder = {
  name: string;
  linkedIn: string;
  photo: string;
  crop?: 'tight';
};

const founders: Founder[] = [
  { name: 'Anthony Weinhofer', photo: anthony, linkedIn: 'https://www.linkedin.com/in/anthonyweinhofer/' },
  { name: 'Kyle Muella', photo: kyle, crop: 'tight', linkedIn: 'https://www.linkedin.com/in/kyle-muella/' },
  { name: 'Jasmine Montrichard', photo: jasmine, linkedIn: 'https://www.linkedin.com/in/jasminemontrichard/' },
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
              <div className={founder.crop ? 'founder-photo founder-photo-tight' : 'founder-photo'}>
                <img src={founder.photo} alt="" width="400" height="400" />
              </div>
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
