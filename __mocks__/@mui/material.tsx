/* eslint-disable @typescript-eslint/no-explicit-any */
export function TextField(props:any) {
  const { children, slotProps, inputProps, inputRef, ...rest } = props;
  const testId = slotProps?.htmlInput?.['data-testid'] || inputProps?.['data-testid'] || rest['data-testid'];
  const style = slotProps?.htmlInput?.style || inputProps?.style || rest.style;
  // real MUI renders `label` as an associated <label>; expose it as the
  // accessible name here so axe sees what real users get
  return <input ref={inputRef} data-testid={testId} style={style} aria-label={rest.label} {...rest}>{children}</input>;
}

export function Checkbox(props:any) {
  const { children, indeterminate, ...rest } = props;
  return (
    <input
      type="checkbox"
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate;
      }}
      {...rest}
    >
      {children}
    </input>
  );
}

export function Switch(props:any) {
  const { children } = props;
  return <input type="checkbox" {...props}>{children}</input>;
}

export function Divider(props:any) {
  return <hr {...props} />;
}

export function TextareaAutosize(props:any) {
  const { children } = props;
  return <input {...props}>{children}</input>;
}

export function Button(props:any) {
  const { children } = props;
  return <button {...props}>{children}</button>;
}

export function Dialog(props:any) {
  const { children, onClose, open, ...rest } = props;
  return (
    <div data-expanded={open} {...rest}>
      {onClose && (
        <button data-testid="dialog-mock-close-button" onClick={() => onClose()} style={{ display: 'none' }}>
          Mock Close
        </button>
      )}
      {children}
    </div>
  );
}

export function DialogActions(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function DialogContentText(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function DialogContent(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function DialogTitle(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function IconButton(props:any) {
  const { children } = props;
  return <button {...props}>{children}</button>;
}

export function Tooltip(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function FormControl(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function FormGroup(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function FormControlLabel(props:any) {
  const { children, control, label, value, onChange, checked, ...rest } = props;
  const controlWithProps = React.isValidElement(control)
    ? React.cloneElement(control as React.ReactElement<any>, {
        value: (control.props as any).value !== undefined ? (control.props as any).value : value,
        onChange: (control.props as any).onChange !== undefined ? (control.props as any).onChange : onChange,
        checked: (control.props as any).checked !== undefined ? (control.props as any).checked : checked,
      })
    : control;
  return <label {...rest}>{controlWithProps}{label}{children}</label>;
}

export function RadioGroup(props: any) {
  const { children, value, onChange, ...rest } = props;
  const childrenWithProps = React.Children.map(children, child => {
    if (React.isValidElement(child)) {
      const element = child as React.ReactElement<any>;
      return React.cloneElement(element, {
        checked: element.props.checked !== undefined ? element.props.checked : element.props.value === value,
        onChange: element.props.onChange !== undefined ? element.props.onChange : onChange,
      });
    }
    return child;
  });
  return <div role="radiogroup" {...rest}>{childrenWithProps}</div>;
}

export function Radio(props: any) {
  const { children, checked, ...rest } = props;
  return <input type="radio" checked={checked} {...rest}>{children}</input>;
}

export function Select(props:any) {
  const { children, labelId, renderValue, value, ...rest } = props;
  // real MUI wires `labelId` to the combobox's accessible name
  return (
    <>
      <select aria-labelledby={labelId} value={value} {...rest}>{children}</select>
      {renderValue ? renderValue(value) : null}
    </>
  );
}

export function MenuItem(props:any) {
  const { children } = props;
  return <option {...props}>{children}</option>;
}

export function InputLabel(props:any) {
  const { children } = props;
  return <p {...props}>{children}</p>;
}

export function CircularProgress(props:any) {
  return <div {...props} />;
}

export function Box(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function Grid(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function Typography(props:any) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { children, gutterBottom, ...rest } = props;
  return <div {...rest}>{children}</div>;
}

export function Chip(props:any) {
  const { label, children } = props;
  return <span {...props}>{label}{children}</span>;
}

export function Table(props:any) {
  const { children } = props;
  return <table {...props}>{children}</table>;
}

export function TableHead(props:any) {
  const { children } = props;
  return <thead {...props}>{children}</thead>;
}

export function TableBody(props:any) {
  const { children } = props;
  return <tbody {...props}>{children}</tbody>;
}

export function TableRow(props:any) {
  const { children } = props;
  return <tr {...props}>{children}</tr>;
}

export function TableCell(props:any) {
  const { children } = props;
  return <td {...props}>{children}</td>;
}

export function TableSortLabel(props:any) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { children, active, direction, ...rest } = props;
  return <span role="button" {...rest}>{children}</span>;
}

export function Card(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

export function CardContent(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

import * as React from 'react';

export function Tabs(props:any) {
  const { children, value, onChange, ...rest } = props;
  const childrenWithProps = React.Children.map(children, child => {
    if (React.isValidElement(child)) {
      const element = child as React.ReactElement<any>;
      return React.cloneElement(element, {
        active: element.props.value === value,
        onClick: (e: any) => {
          if (onChange) {
            onChange(e, element.props.value);
          }
          if (element.props.onClick) {
            element.props.onClick(e);
          }
        }
      });
    }
    return child;
  });
  return <div {...rest}>{childrenWithProps}</div>;
}

export function Tab(props:any) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { label, active, ...rest } = props;
  return <button type="button" {...rest}>{label}</button>;
}

export function Alert(props:any) {
  const { children, onClose, ...rest } = props;
  return (
    <div {...rest}>
      {children}
      {onClose && <button type="button" aria-label="Close" onClick={() => onClose()}>×</button>}
    </div>
  );
}

export function Paper(props:any) {
  const { children } = props;
  return <div {...props}>{children}</div>;
}

// Default to desktop (false) in tests; suites can override per-case.
export function useMediaQuery() {
  return false;
}

export function Accordion(props: any) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { children, expanded, onChange, ...rest } = props;
  return <div data-expanded={expanded} {...rest}>{children}</div>;
}

export function AccordionSummary(props: any) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { children, expandIcon, ...rest } = props;
  return <div {...rest}>{children}</div>;
}

export function AccordionDetails(props: any) {
  const { children, ...rest } = props;
  return <div {...rest}>{children}</div>;
}

export function Autocomplete(props: {
  renderInput: (params: Record<string, unknown>) => React.ReactNode;
  inputValue?: string;
  onInputChange?: (event: React.ChangeEvent<HTMLInputElement>, value: string, reason: string) => void;
  [key: string]: unknown;
}) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
  const { options, value, onChange, renderInput, getOptionLabel, inputValue, onInputChange, ...rest } = props;
  return (
    <div {...rest}>
      {renderInput({
        value: inputValue,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => onInputChange?.(event, event.target.value, 'input'),
      })}
    </div>
  );
}

export function TableContainer(props: {
  children?: React.ReactNode;
  component?: React.ElementType;
  [key: string]: unknown;
}) {
  const { children, component: Component = 'div', ...rest } = props;
  return <Component {...rest}>{children}</Component>;
}

export function TablePagination(props: {
  count: number;
  page: number;
  rowsPerPage: number;
  onPageChange?: (event: React.MouseEvent<HTMLButtonElement> | null, page: number) => void;
  onRowsPerPageChange?: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  rowsPerPageOptions?: Array<number | { value: number; label: string }>;
  component?: React.ElementType;
  className?: string;
  [key: string]: unknown;
}) {
  const {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
    count, page, rowsPerPage, onPageChange, onRowsPerPageChange, rowsPerPageOptions, ...rest
  } = props;
  return (
    <div data-testid="mock-table-pagination" data-page={page} data-rows-per-page={rowsPerPage} data-count={count} {...rest}>
      <span>{`Rows per page: ${rowsPerPage}`}</span>
      <span>{`${page * rowsPerPage + 1}-${Math.min((page + 1) * rowsPerPage, count)} of ${count}`}</span>
      <button type="button" aria-label="Previous page" onClick={(e) => onPageChange?.(e, page - 1)} disabled={page === 0}>
        prev
      </button>
      <button type="button" aria-label="Next page" onClick={(e) => onPageChange?.(e, page + 1)} disabled={(page + 1) * rowsPerPage >= count}>
        next
      </button>
    </div>
  );
}

export function Collapse(props: {
  children?: React.ReactNode;
  in?: boolean;
  unmountOnExit?: boolean;
  timeout?: unknown;
  [key: string]: unknown;
}) {
  const {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Omit MUI-only props from the DOM.
    children, in: inProp, unmountOnExit, timeout, ...rest
  } = props;
  if (!inProp) return null;
  return <div {...rest}>{children}</div>;
}
