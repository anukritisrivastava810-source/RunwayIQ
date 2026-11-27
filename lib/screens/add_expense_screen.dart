import 'package:flutter/material.dart';
import '../features/company/data/repositories/company_repository.dart';
import '../features/expense/data/repositories/expense_repository.dart';
import '../features/expense/domain/models/expense.dart';
import '../core/network/api_exceptions.dart';
import '../widgets/custom_button.dart';
import 'dashboard_screen.dart';

class AddExpenseScreen extends StatefulWidget {
  final String? companyId;
  final String? companyCurrency;
  final ExpenseRepository? expenseRepository;

  const AddExpenseScreen({
    super.key,
    this.companyId,
    this.companyCurrency,
    this.expenseRepository,
  });

  @override
  State<AddExpenseScreen> createState() => _AddExpenseScreenState();
}

class _AddExpenseScreenState extends State<AddExpenseScreen> {
  final _formKey = GlobalKey<FormState>();

  String _title = '';
  double _amount = 0.0;
  String _currency = 'USD';
  ExpenseCategory _category = ExpenseCategory.officeRent;
  ExpenseRecurrence _recurrence = ExpenseRecurrence.monthly;
  String _vendor = '';
  String _notes = '';
  DateTime _expenseDate = DateTime.now();
  bool _isSubmitting = false;

  late final ExpenseRepository _expenseRepo;

  @override
  void initState() {
    super.initState();
    _expenseRepo = widget.expenseRepository ?? ExpenseRepository();
    if (widget.companyCurrency != null && widget.companyCurrency!.isNotEmpty) {
      _currency = widget.companyCurrency!;
    }
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _expenseDate,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100),
    );
    if (picked != null) {
      setState(() {
        _expenseDate = picked;
      });
    }
  }

  Future<void> _submit() async {
    if (_isSubmitting) return;
    if (!_formKey.currentState!.validate()) return;
    _formKey.currentState!.save();

    setState(() {
      _isSubmitting = true;
    });

    try {
      String? activeCompanyId = widget.companyId;
      if (activeCompanyId == null || activeCompanyId.isEmpty) {
        final companies = await CompanyRepository().getCompanies();
        if (companies.isNotEmpty) {
          activeCompanyId = companies.first.id;
        }
      }

      if (activeCompanyId == null || activeCompanyId.isEmpty) {
        throw UnknownException('Active company not found. Please complete onboarding first.');
      }

      final expense = Expense(
        companyId: activeCompanyId,
        title: _title.trim(),
        category: _category,
        amount: _amount,
        currency: ExpenseCurrency.fromJson(_currency),
        recurrence: _recurrence,
        expenseDate: _expenseDate,
        vendor: _vendor.trim().isNotEmpty ? _vendor.trim() : null,
        description: _notes.trim().isNotEmpty ? _notes.trim() : null,
      );

      await _expenseRepo.createExpense(expense);
      DashboardScreen.notifyDataChanged();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Expense added successfully!')),
        );
        if (Navigator.of(context).canPop()) {
          Navigator.of(context).pop(true);
        }
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.message),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('An unexpected error occurred: $e'),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Add Expense'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                initialValue: _title,
                decoration: const InputDecoration(
                  labelText: 'Expense Title',
                  hintText: 'e.g. AWS Cloud Hosting, Office Rent',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.description_outlined),
                ),
                validator: (v) =>
                    v == null || v.trim().isEmpty ? 'Title is required' : null,
                onSaved: (v) => _title = v ?? '',
              ),
              const SizedBox(height: 16),

              DropdownButtonFormField<ExpenseCategory>(
                initialValue: _category,
                decoration: const InputDecoration(
                  labelText: 'Category',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.category_outlined),
                ),
                items: ExpenseCategory.values.map((cat) {
                  return DropdownMenuItem(
                    value: cat,
                    child: Row(
                      children: [
                        Icon(cat.icon, size: 18, color: cat.color),
                        const SizedBox(width: 8),
                        Text(cat.displayName),
                      ],
                    ),
                  );
                }).toList(),
                onChanged: (val) {
                  if (val != null) setState(() => _category = val);
                },
              ),
              const SizedBox(height: 16),

              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    flex: 3,
                    child: TextFormField(
                      initialValue: _amount > 0 ? _amount.toString() : '',
                      decoration: const InputDecoration(
                        labelText: 'Amount',
                        border: OutlineInputBorder(),
                        prefixText: '\$ ',
                      ),
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      validator: (v) {
                        if (v == null || v.trim().isEmpty) {
                          return 'Amount is required';
                        }
                        final parsed = double.tryParse(v);
                        if (parsed == null || parsed <= 0) {
                          return 'Enter a valid amount';
                        }
                        return null;
                      },
                      onSaved: (v) => _amount = double.parse(v!),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    flex: 2,
                    child: DropdownButtonFormField<String>(
                      initialValue: _currency,
                      decoration: const InputDecoration(
                        labelText: 'Currency',
                        border: OutlineInputBorder(),
                      ),
                      items: ['USD', 'INR', 'EUR', 'GBP', 'SGD', 'AED']
                          .map((c) =>
                              DropdownMenuItem(value: c, child: Text(c)))
                          .toList(),
                      onChanged: (val) {
                        if (val != null) setState(() => _currency = val);
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              DropdownButtonFormField<ExpenseRecurrence>(
                initialValue: _recurrence,
                decoration: const InputDecoration(
                  labelText: 'Recurrence',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.repeat),
                ),
                items: ExpenseRecurrence.values.map((rec) {
                  return DropdownMenuItem(
                    value: rec,
                    child: Text(rec.displayName),
                  );
                }).toList(),
                onChanged: (val) {
                  if (val != null) setState(() => _recurrence = val);
                },
              ),
              const SizedBox(height: 16),

              TextFormField(
                initialValue: _vendor,
                decoration: const InputDecoration(
                  labelText: 'Vendor / Provider (optional)',
                  hintText: 'e.g. Amazon Web Services, Google, WeWork',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.storefront_outlined),
                ),
                onSaved: (v) => _vendor = v ?? '',
              ),
              const SizedBox(height: 16),

              InkWell(
                onTap: _pickDate,
                child: InputDecorator(
                  decoration: const InputDecoration(
                    labelText: 'Expense Date',
                    border: OutlineInputBorder(),
                    suffixIcon: Icon(Icons.calendar_today, size: 20),
                  ),
                  child: Text(
                    '${_expenseDate.year}-${_expenseDate.month.toString().padLeft(2, '0')}-${_expenseDate.day.toString().padLeft(2, '0')}',
                    style: theme.textTheme.bodyMedium,
                  ),
                ),
              ),
              const SizedBox(height: 16),

              TextFormField(
                initialValue: _notes,
                decoration: const InputDecoration(
                  labelText: 'Notes / Description (optional)',
                  border: OutlineInputBorder(),
                ),
                maxLines: 2,
                onSaved: (v) => _notes = v ?? '',
              ),
              const SizedBox(height: 36),

              CustomButton(
                text: 'Add Expense',
                isLoading: _isSubmitting,
                onPressed: _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
