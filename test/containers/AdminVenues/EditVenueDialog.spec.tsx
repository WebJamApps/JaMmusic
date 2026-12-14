/* eslint-disable @typescript-eslint/no-explicit-any */
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { customFetch } from 'src/lib/fetch.utils';
import type { VenueListingSuggestion } from 'src/containers/AdminVenues/venue-address-lookup';
import { NO_MAP_POSITION_MESSAGE } from 'src/containers/AdminVenues/venue-shared.utils';
import { EditVenueDialog } from 'src/containers/AdminVenues/EditVenueDialog';
import adminVenuesUtils, { FACEBOOK_PAGE_ID_ERROR, type Ivenue } from 'src/containers/AdminVenues/admin-venues.utils';

vi.mock('src/lib/fetch.utils', () => ({ customFetch: vi.fn() }));

interface AutocompleteMockProps {
  inputValue: string; options: VenueListingSuggestion[];
  onInputChange: (event: unknown, value: string, reason: string) => void;
  onChange: (event: unknown, value: VenueListingSuggestion) => void;
  renderInput: (props: Record<string, unknown>) => React.ReactNode;
  getOptionLabel: (option: VenueListingSuggestion) => string;
}

vi.mock('@mui/material', async () => {
  const mockMui = await import('../../../__mocks__/@mui/material');
  return {
    ...mockMui,
    Autocomplete: (props: AutocompleteMockProps) => {
      return (
        <div data-testid="mock-autocomplete">
          {props.renderInput({
            role: 'combobox',
            value: props.inputValue || '',
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
              if (props.onInputChange) {
                props.onInputChange(e, e.target.value, 'input');
              }
            },
            slotProps: {
              input: {
                role: 'combobox',
              },
            },
          })}
          {props.options && props.options.length > 0 && (
            <div data-testid="mock-autocomplete-options">
              {props.options.map((option: VenueListingSuggestion) => {
                const label = props.getOptionLabel ? props.getOptionLabel(option) : option.name;
                return (
                  <button
                    key={option.listingId || label}
                    onClick={(e) => {
                      if (props.onChange) {
                        props.onChange(e, option);
                      }
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    },
  };
});

const venue: Ivenue = {
  _id: 'v1', name: 'Mac n Bob', address: '123 Campbell Ave', city: 'Salem', usState: 'VA', venueType: 'MidRangeCafeBar',
  bookingStatus: 'booking', outreachEligible: false, inScope: true, payAmount: 150, personalFavorite: true,
};

describe('EditVenueDialog', () => {
  beforeEach(() => {
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome').mockResolvedValue({
      venue: { _id: 'new', name: 'New', location: { type: 'Point', coordinates: [-80.05, 37.29] } } as Ivenue,
      outcome: 'created',
      status: 201,
    });
    vi.spyOn(adminVenuesUtils, 'updateVenue').mockResolvedValue({
      ...venue,
      location: { type: 'Point', coordinates: [-80.05, 37.29] },
    } as Ivenue);
    vi.spyOn(adminVenuesUtils, 'fetchWarningVenues').mockResolvedValue([]);
  });

  it('saves the venue and calls onSaved', async () => {
    const onSaved = vi.fn();
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      name: 'Mac n Bob',
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('saves gigInterval and resumeBooking inputs', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-giginterval'), { target: { value: '3' } }); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-resumebooking'), { target: { value: '2026-11-20' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      gigInterval: 3, resumeBooking: '2026-11-20',
    }));
  });

  it('saves templateOverride selection', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-override'), { target: { value: 'MidRangeCafeBar' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      templateOverride: 'MidRangeCafeBar',
    }));
  });

  it('saves audienceAttention, payAmount, and personalFavorite fields', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-attention'), { target: { value: 'high' } }); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-pay'), { target: { value: '175' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-personal-favorite')); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      audienceAttention: 'high', payAmount: 175, personalFavorite: false,
    }));
  });

  it('renders familyNearby checkbox as enabled, allows toggling, and includes in save payload', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={{ ...venue, familyNearby: true }} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    const familyCheckbox = screen.getByTestId('edit-venue-family-nearby');
    expect(familyCheckbox).not.toBeDisabled();
    expect(familyCheckbox).toBeChecked();

    await act(async () => {
      fireEvent.click(familyCheckbox);
    });
    expect(familyCheckbox).not.toBeChecked();

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      familyNearby: false,
    }));
  });

  it('omits familyNearby from payload when checkbox is not touched, preserving backend derived path', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={{ ...venue, familyNearby: true }} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '456 New St' } });
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.not.objectContaining({
      familyNearby: expect.anything(),
    }));
  });

  it('omits familyNearby from create payload when checkbox is not touched', async () => {
    const onSaved = vi.fn();
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Untouched Family Venue' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'NC' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '28202' } });
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.not.objectContaining({
      familyNearby: expect.anything(),
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('displays Auto-derived status and hides recompute button when venue has no manual override', async () => {
    await act(async () => {
      render(
        <EditVenueDialog
          open
          venue={{ ...venue, familyNearby: true, familyNearbyOverride: false }}
          token="tk"
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />,
      );
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived');
    expect(screen.queryByTestId('edit-venue-family-nearby-recompute')).not.toBeInTheDocument();
  });

  it('displays Manual override and allows recomputing from address, sending familyNearby: null on save', async () => {
    const onSaved = vi.fn();
    await act(async () => {
      render(
        <EditVenueDialog
          open
          venue={{ ...venue, familyNearby: true, familyNearbyOverride: true }}
          token="tk"
          onClose={vi.fn()}
          onSaved={onSaved}
        />,
      );
    });

    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Manual override');
    const recomputeBtn = screen.getByTestId('edit-venue-family-nearby-recompute');
    expect(recomputeBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(recomputeBtn);
    });

    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived on save');
    expect(screen.queryByTestId('edit-venue-family-nearby-recompute')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });

    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      familyNearby: null,
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('shows recompute affordance after manual checkbox toggle and sends null if recomputed', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={{ ...venue, familyNearby: false }} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived');
    expect(screen.queryByTestId('edit-venue-family-nearby-recompute')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Manual override');
    expect(screen.getByTestId('edit-venue-family-nearby-recompute')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby-recompute'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived on save');

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      familyNearby: null,
    }));
  });

  it('reverts recomputed state back to manual override if user clicks checkbox again', async () => {
    await act(async () => {
      render(
        <EditVenueDialog
          open
          venue={{ ...venue, familyNearby: true, familyNearbyOverride: true }}
          token="tk"
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />,
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby-recompute'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived on save');

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Manual override');
    expect(screen.getByTestId('edit-venue-family-nearby-recompute')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      familyNearby: false,
    }));
  });

  it('omits familyNearby on create if user toggles checkbox then clicks recompute from address', async () => {
    const onSaved = vi.fn();
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Recomputed Venue' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'NC' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '28202' } });
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Manual override');

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby-recompute'));
    });
    expect(screen.getByTestId('edit-venue-family-nearby-status')).toHaveTextContent('Auto-derived on save');

    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.not.objectContaining({
      familyNearby: expect.anything(),
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('omits templateOverride and audienceAttention when empty or unset', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.not.objectContaining({
      templateOverride: expect.anything(),
      audienceAttention: expect.anything(),
    }));
  });

  it('propagates a toggled checkbox into the saved payload', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /outreach eligible/i })); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({ outreachEligible: true }));
  });

  it('edits the text/contact fields and toggles into the saved payload', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    const change = (testid: string, value: string) => fireEvent.change(screen.getByTestId(testid), { target: { value } });
    await act(async () => {
      change('edit-venue-city', 'Roanoke');
      change('edit-venue-state', 'VA');
      change('edit-venue-type', 'Originals');
      change('edit-venue-contact', 'Pat');
      change('edit-venue-email', 'pat@v.com');
      change('edit-venue-secondary-email', 'sec@v.com');
      change('edit-venue-phone', '540-555-1212');
      change('edit-venue-website', 'https://v.com');
      change('edit-venue-pay', '120');
      change('edit-venue-notes', 'great room');
    });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-personal-favorite')); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      city: 'Roanoke', usState: 'VA', venueType: 'Originals', contactName: 'Pat',
      email: 'pat@v.com', secondaryEmail: 'sec@v.com', phone: '540-555-1212', website: 'https://v.com', payAmount: 120, notes: 'great room',
    }));
  });

  it('rejects invalid primary email address', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-email'), { target: { value: 'not-an-email' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('Primary Email is invalid');
  });

  it('rejects invalid secondary email address', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-secondary-email'), { target: { value: 'not-an-email' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('Secondary Email is invalid');
  });

  it('clears payAmount back to undefined when emptied', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={{ ...venue, payAmount: 150 }} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-pay'), { target: { value: '' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({ payAmount: undefined }));
  });

  it('blocks save and shows an error when the name is empty', async () => {
    const blank: Ivenue = { ...venue, name: '' };
    await act(async () => { render(<EditVenueDialog open venue={blank} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error')).toBeDefined();
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('shows an error when the update rejects', async () => {
    vi.spyOn(adminVenuesUtils, 'updateVenue').mockRejectedValue(new Error('nope'));
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('nope');
  });

  it('calls onClose when Cancel is clicked', () => {
    const onClose = vi.fn();
    render(<EditVenueDialog open venue={venue} token="tk" onClose={onClose} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByTestId('edit-venue-cancel'));
    expect(onClose).toHaveBeenCalled();
  });

  it('does not call onClose on backdrop click', async () => {
    const onClose = vi.fn();
    const { container } = render(<EditVenueDialog open venue={venue} token="tk" onClose={onClose} onSaved={vi.fn()} />);
    const backdrop = container.querySelector('.MuiBackdrop-root');
    if (backdrop) {
      await act(async () => { fireEvent.click(backdrop); });
      expect(onClose).not.toHaveBeenCalled();
    }
  });

  it('creates a new venue when venue is null', async () => {
    const onSaved = vi.fn();
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'NC' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '28202' } });
      fireEvent.click(screen.getByTestId('edit-venue-family-nearby'));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
      name: 'New Cafe',
      address: '123 Campbell Ave',
      usState: 'NC',
      country: 'US',
      zipCode: '28202',
      familyNearby: true,
    }));
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.not.objectContaining({
      templateOverride: expect.anything(),
      audienceAttention: expect.anything(),
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('keeps existing Notes editable and never saves a verification date when editing', async () => {
    // The backend can still return a stored date until its field is retired.
    const storedVenue = { ...venue, notes: 'Venue details verified on 2026-07-20', lastVerified: '2026-07-20T00:00:00.000Z' };
    await act(async () => { render(<EditVenueDialog open venue={storedVenue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    expect(screen.queryByTestId('edit-venue-lastverified')).not.toBeInTheDocument();
    expect(screen.getByTestId('edit-venue-notes')).toHaveValue('Venue details verified on 2026-07-20');
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-notes'), { target: { value: 'Venue details verified on 2026-07-20. Call first.' } });
    });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    const payload = vi.mocked(adminVenuesUtils.updateVenue).mock.lastCall?.[2];
    expect(payload?.notes).toBe('Venue details verified on 2026-07-20. Call first.');
    expect(Object.keys(payload ?? {})).not.toContain('lastVerified');
  });

  it('saves Notes and no verification date when creating', async () => {
    await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    expect(screen.queryByTestId('edit-venue-lastverified')).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '100 Main St' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'VA' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24153' } });
      fireEvent.change(screen.getByTestId('edit-venue-notes'), { target: { value: 'Checked by phone' } });
    });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    const payload = vi.mocked(adminVenuesUtils.createVenueWithOutcome).mock.lastCall?.[1];
    expect(payload?.notes).toBe('Checked by phone');
    expect(Object.keys(payload ?? {})).not.toContain('lastVerified');
  });

  it('validates that zip code is required when creating a venue', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('Zip code is required');
    expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
  });

  it('validates that zip code must be a 5-digit code', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '2820' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('Zip code must be a valid 5-digit ZIP code');
    expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
  });

  it('accepts a valid ZIP+4 format when creating a venue', async () => {
    const onSaved = vi.fn();
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'VA' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24011-1234' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
      name: 'New Cafe',
      zipCode: '24011-1234',
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('validates that state is required for US venues', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '28202' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('State is required for US venues');
    expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
  });

  it('validates and auto-prefixes website URL', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-website'), { target: { value: 'google.com' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      website: 'https://google.com',
    }));
  });

  it('rejects invalid website URLs', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-website'), { target: { value: 'not-a-url' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('A valid website URL is required');
  });

  it('loads instagramUsername from venue prop into form', async () => {
    const venueWithIg: Ivenue = { ...venue, instagramUsername: 'the_spot_kirk' };
    await act(async () => {
      render(<EditVenueDialog open venue={venueWithIg} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    expect(screen.getByTestId('edit-venue-instagram-username')).toHaveValue('the_spot_kirk');
  });

  it('validates and sends valid instagramUsername on save', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-instagram-username'), { target: { value: 'slowplay.brewing_1' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      instagramUsername: 'slowplay.brewing_1',
    }));
  });

  it.each(['@badhandle', 'bad handle', 'a'.repeat(31)])('rejects invalid instagramUsername "%s" and sends nothing', async (invalid) => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-instagram-username'), { target: { value: invalid } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    const expectedError = 'Instagram username must contain only letters, numbers, periods and underscores, '
      + 'up to 30 characters, without @';
    expect(screen.getByTestId('edit-venue-error')).toHaveTextContent(expectedError);
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('accepts blank instagramUsername and saves successfully', async () => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-instagram-username'), { target: { value: '   ' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      name: 'Mac n Bob',
    }));
  });

  it('loads facebookPageId from venue prop into form', async () => {
    const venueWithFb: Ivenue = { ...venue, facebookPageId: '378590115336095' };
    await act(async () => {
      render(<EditVenueDialog open venue={venueWithFb} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    expect(screen.getByTestId('edit-venue-facebook-page-id')).toHaveValue('378590115336095');
  });

  it.each([
    '378590115336095',
    'https://www.instagram.com/explore/locations/378590115336095/durty-bull-brewing-company-gastonia/',
    'instagram.com/explore/locations/378590115336095/durty-bull-brewing-company-gastonia/',
    'https://www.instagram.com/explore/locations/378590115336095/durty-bull-brewing-company-gastonia/?hl=en',
    'https://www.instagram.com/explore/locations/378590115336095',
  ])('keeps 378590115336095 from facebookPageId input "%s" and sends it on save', async (input) => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-facebook-page-id'), { target: { value: input } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      facebookPageId: '378590115336095',
    }));
  });

  it('clears facebookPageId when an empty field is saved on a venue that had one', async () => {
    const venueWithFb: Ivenue = { ...venue, facebookPageId: '378590115336095' };
    await act(async () => {
      render(<EditVenueDialog open venue={venueWithFb} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-facebook-page-id'), { target: { value: '' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({
      facebookPageId: '',
    }));
  });

  it.each([
    'https://www.facebook.com/profile.php?id=61562765818551',
    'https://www.instagram.com/joshua.v.sherman/',
    'abc',
    '123456789012345678901',
  ])('refuses invalid facebookPageId "%s" with the field error and sends nothing', async (invalid) => {
    await act(async () => {
      render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-facebook-page-id'), { target: { value: invalid } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(screen.getByTestId('edit-venue-error')).toHaveTextContent(FACEBOOK_PAGE_ID_ERROR);
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('supports non-US countries with free-text region field', async () => {
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome').mockResolvedValue({ venue: {} as Ivenue, outcome: 'created', status: 201 });
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Global Club' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '12345' } });
      fireEvent.change(screen.getByTestId('edit-venue-country'), { target: { value: 'CA' } });
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-region'), { target: { value: 'Ontario' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
      name: 'Global Club',
      address: '123 Campbell Ave',
      country: 'CA',
      region: 'Ontario',
      usState: '',
      zipCode: '12345',
    }));
  });

  it('warns on duplicate venue name and cancels save if user rejects confirm', async () => {
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome').mockResolvedValue({ venue: {} as Ivenue, outcome: 'created', status: 201 });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const existing: Ivenue[] = [{ _id: 'v1', name: 'Existing Venue' }];
    await act(async () => {
      render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} existingVenues={existing} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'existing venue' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'VA' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '123 Campbell Ave' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24011' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('edit-venue-save'));
    });
    expect(confirmSpy).toHaveBeenCalled();
    expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('blocks save and shows an error when creating a venue with empty address', async () => {
    await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Venue' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe('Street address is required');
    expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
  });

  it('blocks save and shows an error when clearing address on a venue that has one', async () => {
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe("Address can't be removed — enter the corrected address");
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('blocks save and shows an error when clearing zip code on a venue that has one', async () => {
    const venueWithZip: Ivenue = { ...venue, zipCode: '24011' };
    await act(async () => { render(<EditVenueDialog open venue={venueWithZip} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error').innerHTML).toBe("Zip code can't be removed — enter the corrected zip code");
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('allows saving an existing venue that has no address with an empty address', async () => {
    const legacyVenue: Ivenue = { ...venue, address: '' };
    const onSaved = vi.fn();
    await act(async () => { render(<EditVenueDialog open venue={legacyVenue} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({ address: '' }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('allows saving an existing venue that has no zip code with an empty zip code', async () => {
    const onSaved = vi.fn();
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({ name: 'Mac n Bob' }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('allows saving an updated zip code on existing venue', async () => {
    const onSaved = vi.fn();
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    await act(async () => { fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24153' } }); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(adminVenuesUtils.updateVenue).toHaveBeenCalledWith('tk', 'v1', expect.objectContaining({ zipCode: '24153' }));
    expect(onSaved).toHaveBeenCalled();
  });

  it('surfaces backend notice and server-returned normalized address on save', async () => {
    const onSaved = vi.fn();
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome').mockResolvedValue({ venue: {
      _id: 'v2',
      name: 'Macados',
      address: '100 N Main St',
      notice: 'email also used by Macados Roanoke',
    } as unknown as Ivenue, outcome: 'created', status: 201 });

    await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    await act(async () => {
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Macados' } });
      fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '100 North Main Street' } });
      fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'VA' } });
      fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24011' } });
    });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });

    expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
      name: 'Macados',
      address: '100 North Main Street',
      zipCode: '24011',
    }));
    expect(screen.getByTestId('edit-venue-notice').innerHTML).toBe('email also used by Macados Roanoke');
    expect(onSaved).toHaveBeenCalled();
  });

  it('shows an inventory error and retries without clearing entered values', async () => {
    vi.spyOn(adminVenuesUtils, 'fetchWarningVenues')
      .mockRejectedValueOnce(new Error('Inventory unavailable')).mockResolvedValueOnce([]);
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
    fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Retained name' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Inventory unavailable');
    expect(screen.getByTestId('edit-venue-save')).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByText('Retry existing-venue check')); });
    expect(screen.getByTestId('edit-venue-name')).toHaveValue('Retained name');
    expect(screen.getByTestId('edit-venue-save')).not.toBeDisabled();
  });

  it('ignores an inventory response after closing the dialog', async () => {
    let resolveInventory: (venues: Ivenue[]) => void = () => {};
    vi.spyOn(adminVenuesUtils, 'fetchWarningVenues').mockReturnValue(new Promise((resolve) => { resolveInventory = resolve; }));
    const { rerender } = render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    rerender(<EditVenueDialog open={false} venue={venue} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />);
    await act(async () => { resolveInventory([]); });
    expect(adminVenuesUtils.updateVenue).not.toHaveBeenCalled();
  });

  it('retains all inputs after a create refusal and reports the confirmed retry outcome', async () => {
    const onSaved = vi.fn();
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome')
      .mockRejectedValueOnce(new Error('Ambiguous venue matches'))
      .mockResolvedValueOnce({
        venue: { ...venue, location: { type: 'Point', coordinates: [-80.05, 37.29] } },
        status: 200,
        outcome: 'updated',
      });
    await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    const fields = { name: 'New Cafe', address: '1 Main St', city: 'Salem', zip: '24153', state: 'VA', website: 'example.test' };
    for (const [field, value] of Object.entries(fields)) {
      fireEvent.change(screen.getByTestId(`edit-venue-${field}`), { target: { value } });
    }
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(screen.getByTestId('edit-venue-error')).toHaveTextContent('Ambiguous venue matches');
    expect(screen.getByTestId('edit-venue-address')).toHaveValue('1 Main St');
    expect(screen.getByTestId('edit-venue-website')).toHaveValue('example.test');
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(onSaved).toHaveBeenCalledWith('Existing venue updated');
  });

  it('includes the no-position message when saved venue has no location on create', async () => {
    const onSaved = vi.fn();
    vi.spyOn(adminVenuesUtils, 'createVenueWithOutcome').mockResolvedValueOnce({
      venue: { _id: 'no-loc', name: 'New Cafe' },
      status: 201,
      outcome: 'created',
    });
    await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={onSaved} />); });
    fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'New Cafe' } });
    fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '1 Main St' } });
    fireEvent.change(screen.getByTestId('edit-venue-city'), { target: { value: 'Salem' } });
    fireEvent.change(screen.getByTestId('edit-venue-state'), { target: { value: 'VA' } });
    fireEvent.change(screen.getByTestId('edit-venue-zip'), { target: { value: '24153' } });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(onSaved).toHaveBeenCalledWith(`Venue created. ${NO_MAP_POSITION_MESSAGE}`);
  });

  it('includes the no-position message when saved venue has no location on edit', async () => {
    const onUpdated = vi.fn();
    vi.spyOn(adminVenuesUtils, 'updateVenue').mockResolvedValueOnce({ ...venue, location: undefined });
    await act(async () => { render(<EditVenueDialog open venue={venue} token="tk" onClose={vi.fn()} onSaved={onUpdated} />); });
    await act(async () => { fireEvent.click(screen.getByTestId('edit-venue-save')); });
    expect(onUpdated).toHaveBeenCalledWith(`Existing venue updated. ${NO_MAP_POSITION_MESSAGE}`);
  });

  describe('backend venue listings lookup', () => {
    const listing: VenueListingSuggestion = {
      listingId: 'listing-1',
      name: 'Durty Bull Brewing',
      street: '123 Campbell Ave',
      city: 'Roanoke',
      state: 'VA',
      zipCode: '24011-1234',
      website: 'https://durtybull.example',
      lat: 37.27,
      lng: -79.94,
    };
    const optionLabel = 'Durty Bull Brewing — 123 Campbell Ave, Roanoke';
    beforeEach(() => {
      vi.useRealTimers();
      vi.mocked(customFetch).mockImplementation(async () => new Response(JSON.stringify([listing])));
    });
    const openDialog = async () => {
      await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Durty Bull' } });
      await screen.findByText(optionLabel);
    };
    it('maps the selected listing fields, empty website, and coordinates into the saved form', async () => {
      await openDialog();
      fireEvent.click(screen.getByText(optionLabel));
      await waitFor(() => expect(screen.getByTestId('edit-venue-city')).toHaveValue('Roanoke'));
      expect(screen.getByTestId('edit-venue-name')).toHaveValue('Durty Bull Brewing');
      expect(screen.getByTestId('edit-venue-address')).toHaveValue('123 Campbell Ave');
      expect(screen.getByTestId('edit-venue-website')).toHaveValue('https://durtybull.example');
      fireEvent.click(screen.getByTestId('edit-venue-save'));
      await waitFor(() => expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
        name: 'Durty Bull Brewing',
        address: '123 Campbell Ave',
        city: 'Roanoke',
        usState: 'VA',
        zipCode: '24011',
        website: 'https://durtybull.example',
        location: { type: 'Point', coordinates: [-79.94, 37.27] },
      })));
    });
    it('keeps an already typed website as typed when selecting a listing', async () => {
      await openDialog();
      fireEvent.change(screen.getByTestId('edit-venue-website'), { target: { value: 'https://typed.example' } });
      fireEvent.click(screen.getByText(optionLabel));
      await waitFor(() => expect(screen.getByTestId('edit-venue-city')).toHaveValue('Roanoke'));
      expect(screen.getByTestId('edit-venue-website')).toHaveValue('https://typed.example');
    });
    it('discards an older search response when newer text is typed', async () => {
      let finishOld: (response: Response) => void = () => { throw new Error('No pending search'); };
      vi.mocked(customFetch)
        .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
        .mockImplementationOnce(async () => new Response(JSON.stringify([listing])));
      await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Old' } });
      await waitFor(() => expect(customFetch).toHaveBeenCalledTimes(1));
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Durty Bull' } });
      await act(async () => {
        finishOld(new Response(JSON.stringify([{ ...listing, listingId: 'old', name: 'Old Cafe' }])));
      });
      await screen.findByText(optionLabel);
      expect(screen.queryByText(/Old Cafe/)).not.toBeInTheDocument();
    });
    it('retains typed input when listings have not loaded (503) and still enforces required fields', async () => {
      vi.mocked(customFetch).mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Venue listings have not loaded yet' }), { status: 503 }));
      await act(async () => { render(<EditVenueDialog open venue={null} token="tk" onClose={vi.fn()} onSaved={vi.fn()} />); });
      fireEvent.change(screen.getByTestId('edit-venue-name'), { target: { value: 'Manual Venue' } });
      await screen.findByText(/Venue listings have not loaded yet/);
      expect(screen.getByTestId('edit-venue-name')).toHaveValue('Manual Venue');
      fireEvent.click(screen.getByTestId('edit-venue-save'));
      await screen.findByTestId('edit-venue-error');
      expect(adminVenuesUtils.createVenueWithOutcome).not.toHaveBeenCalled();
    });
    it('drops a selected coordinate when the address is manually changed', async () => {
      await openDialog();
      fireEvent.click(screen.getByText(optionLabel));
      await waitFor(() => expect(screen.getByTestId('edit-venue-city')).toHaveValue('Roanoke'));
      fireEvent.change(screen.getByTestId('edit-venue-address'), { target: { value: '999 Manual St' } });
      fireEvent.click(screen.getByTestId('edit-venue-save'));
      await waitFor(() => expect(adminVenuesUtils.createVenueWithOutcome).toHaveBeenCalledWith('tk', expect.objectContaining({
        address: '999 Manual St', location: undefined,
      })));
    });
  });
});
