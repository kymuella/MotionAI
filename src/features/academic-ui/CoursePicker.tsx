import { courseIcons, type CourseIconId } from '../../../shared/types';
import { Icon } from './Icon';

const labels: Record<CourseIconId, string> = {
  auto: 'Automatic',
  book: 'Book',
  math: 'Math',
  code: 'Programming',
  atom: 'Physics',
  idea: 'Ideas',
  briefcase: 'Business',
  flask: 'Chemistry',
  leaf: 'Biology',
  heart: 'Health',
  globe: 'Geography',
  music: 'Music',
  palette: 'Art',
  cap: 'Education',
  progress: 'Statistics',
  bolt: 'Engineering',
  scale: 'Law',
  languages: 'Languages',
};
export function CoursePicker({
  value = 'auto',
  onChange,
  disabled,
}: {
  value?: CourseIconId;
  onChange: (id: CourseIconId) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="course-picker" disabled={disabled}>
      <legend>
        Course icon <small>· {labels[value]}</small>
      </legend>
      <div>
        {courseIcons.map((id) => (
          <button
            key={id}
            type="button"
            aria-label={labels[id]}
            title={labels[id]}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
          >
            {id === 'auto' ? 'Auto' : <Icon name={id} size={20} />}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
