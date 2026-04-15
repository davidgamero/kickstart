import React, {useState, useCallback} from 'react';
import {createReactComponent} from '../../vendor/a2ui/react/adapter';
import {ChoicePickerApi} from '../../vendor/a2ui/web_core/basic_catalog/index';
import {
  RadioGroup as FluentRadioGroup,
  Radio,
  ToggleButton,
  Input,
  Label,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {Checkmark20Filled} from '@fluentui/react-icons';

type _Option = any;

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    marginTop: tokens.spacingVerticalS,
    marginBottom: tokens.spacingVerticalS,
    width: '100%',
  },
  chipContainer: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  listContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
  },
  optionButton: {
    justifyContent: 'flex-start',
    width: '100%',
    fontWeight: tokens.fontWeightRegular,
  },
});

export const ChoicePicker = createReactComponent(ChoicePickerApi, ({props, context}) => {
  const [filter, setFilter] = useState('');
  const [localValues, setLocalValues] = useState<string[]>(() =>
    Array.isArray(props.value) ? props.value : []
  );
  const classes = useStyles();

  const boundValues = Array.isArray(props.value) ? props.value : [];
  const values = localValues.length > 0 ? localValues : boundValues;
  const isMutuallyExclusive = props.variant === 'mutuallyExclusive';

  const onToggle = useCallback((val: string) => {
    let newValues: string[];
    if (isMutuallyExclusive) {
      newValues = [val];
    } else {
      newValues = values.includes(val)
        ? values.filter((v: string) => v !== val)
        : [...values, val];
    }

    setLocalValues(newValues);

    if (props.setValue) {
      try { props.setValue(newValues); } catch { /* no-op */ }
    }

    const selectedLabels = (props.options || [])
      .filter((opt: _Option) => newValues.includes(opt.value))
      .map((opt: _Option) => opt.label);

    if (typeof (props as any).action === 'function') {
      (props as any).action();
    } else {
      context.dispatchAction({
        event: {
          name: 'choice-picker:change',
          context: { selected: selectedLabels.join(', '), values: newValues },
        },
      });
    }
  }, [values, isMutuallyExclusive, props, context]);

  const options = (props.options || []).filter(
    (opt: _Option) =>
      !props.filterable ||
      filter === '' ||
      String(opt.label).toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className={classes.root}>
      {props.label && <Label weight="semibold">{props.label}</Label>}
      {props.filterable && (
        <Input
          placeholder="Filter options..."
          aria-label="Filter options"
          value={filter}
          onChange={(_e, data) => setFilter(data.value)}
        />
      )}

      {props.displayStyle === 'chips' ? (
        <div className={classes.chipContainer}>
          {options.map((opt: _Option, i: number) => {
            const isSelected = values.includes(opt.value);
            return (
              <ToggleButton
                key={i}
                checked={isSelected}
                onClick={() => onToggle(opt.value)}
                shape="circular"
                size="small"
              >
                {opt.label}
              </ToggleButton>
            );
          })}
        </div>
      ) : isMutuallyExclusive ? (
        <FluentRadioGroup
          value={values[0] || ''}
          onChange={(_e, data) => onToggle(data.value)}
        >
          {options.map((opt: _Option, i: number) => (
            <Radio key={i} value={opt.value} label={opt.label} />
          ))}
        </FluentRadioGroup>
      ) : (
        <div className={classes.listContainer}>
          {options.map((opt: _Option, i: number) => {
            const isSelected = values.includes(opt.value);
            return (
              <ToggleButton
                key={i}
                checked={isSelected}
                onClick={() => onToggle(opt.value)}
                className={classes.optionButton}
                icon={isSelected ? <Checkmark20Filled /> : undefined}
                size="medium"
                appearance={isSelected ? 'primary' : 'secondary'}
              >
                {opt.label}
              </ToggleButton>
            );
          })}
        </div>
      )}
    </div>
  );
});
