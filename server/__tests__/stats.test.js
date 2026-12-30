const { getStats } = require('../src/controllers/statsController');
const store = require('../src/db/store');

jest.mock('../src/db/store');

describe('statsController', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            user: { id: 'user123' },
            params: { trackerId: 'trk_1' },
            query: { start: '2025-12-01', end: '2025-12-07', today: '2025-12-08' }
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
    });

    test('returns rawDays for valid tracker and range', async () => {
        const mockDays = [
            { id: '2025-12-01', status: 'on_target', plannedTarget: 0, actualValue: 0, logged: true },
            { id: '2025-12-02', status: 'over_target', plannedTarget: 1, actualValue: 2, logged: true }
        ];
        store.getTrackerDaysInRange.mockResolvedValue(mockDays);

        await getStats(req, res);

        expect(store.getTrackerDaysInRange).toHaveBeenCalledWith(
            'user123',
            'trk_1',
            '2025-12-01',
            '2025-12-07',
            '2025-12-08'
        );
        expect(res.json).toHaveBeenCalledWith({ rawDays: mockDays });
    });

    test('returns 404 when tracker does not exist', async () => {
        store.getTrackerDaysInRange.mockResolvedValue(null);

        await getStats(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
    });
});
