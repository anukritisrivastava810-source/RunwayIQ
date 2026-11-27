import 'package:flutter/material.dart';
import '../../domain/models/onboarding_models.dart';
import '../../../../../widgets/custom_button.dart';

class CompanyInfoStep extends StatefulWidget {
  final OnboardingData data;
  final VoidCallback onNext;

  const CompanyInfoStep({
    super.key,
    required this.data,
    required this.onNext,
  });

  @override
  State<CompanyInfoStep> createState() => _CompanyInfoStepState();
}

class _CompanyInfoStepState extends State<CompanyInfoStep> {
  static final RegExp _emailRegex = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');
  final _formKey = GlobalKey<FormState>();

  late String _name;
  late String _email;
  late String _password;
  late String _industry;
  late String _stage;
  late String _country;
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    _name = widget.data.company?.name ?? '';
    _email = widget.data.company?.email ?? '';
    _password = widget.data.company?.password ?? '';
    _industry = widget.data.company?.industry ?? 'SaaS';
    _stage = widget.data.company?.stage ?? 'Seed';
    _country = widget.data.company?.country ?? 'United States';
  }

  void _submit() {
    if (_formKey.currentState!.validate()) {
      _formKey.currentState!.save();

      widget.data.company = CompanyDetails(
        name: _name.trim(),
        industry: _industry,
        stage: _stage,
        country: _country,
        currency: widget.data.company?.currency ?? 'USD',
        foundedDate: widget.data.company?.foundedDate ?? DateTime.now(),
        email: _email.trim(),
        password: _password,
      );

      widget.onNext();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24.0),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Company Information',
              style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Text(
              'Create your workspace account and tell us about your startup.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
            const SizedBox(height: 24),

            TextFormField(
              key: const Key('onboarding_company_name'),
              initialValue: _name,
              decoration: const InputDecoration(
                labelText: 'Company Name',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.business),
              ),
              validator: (value) =>
                  value == null || value.trim().isEmpty ? 'Company name is required' : null,
              onSaved: (value) => _name = value!.trim(),
            ),
            const SizedBox(height: 16),

            TextFormField(
              key: const Key('onboarding_company_email'),
              initialValue: _email,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'Company Email',
                hintText: 'founder@company.com',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.email_outlined),
              ),
              validator: (value) {
                final trimmed = value?.trim() ?? '';
                if (trimmed.isEmpty) return 'Company email is required';
                if (!_emailRegex.hasMatch(trimmed)) {
                  return 'Please enter a valid email address';
                }
                return null;
              },
              onSaved: (value) => _email = value!.trim(),
            ),
            const SizedBox(height: 16),

            TextFormField(
              key: const Key('onboarding_password'),
              initialValue: _password,
              obscureText: _obscurePassword,
              decoration: InputDecoration(
                labelText: 'Password',
                hintText: 'Minimum 6 characters',
                border: const OutlineInputBorder(),
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                  key: const Key('onboarding_password_visibility_toggle'),
                  tooltip: _obscurePassword ? 'Show password' : 'Hide password',
                  icon: Icon(
                    _obscurePassword
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined,
                  ),
                  onPressed: () {
                    setState(() {
                      _obscurePassword = !_obscurePassword;
                    });
                  },
                ),
              ),
              validator: (value) {
                if (value == null || value.isEmpty) {
                  return 'Password is required';
                }
                if (value.length < 6) {
                  return 'Password must be at least 6 characters';
                }
                return null;
              },
              onSaved: (value) => _password = value!,
            ),
            const SizedBox(height: 16),

            DropdownButtonFormField<String>(
              initialValue: _industry,
              decoration: const InputDecoration(
                labelText: 'Industry',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.category),
              ),
              items: ['SaaS', 'Fintech', 'Healthtech', 'Edtech', 'E-commerce', 'Other']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (value) {
                if (value != null) setState(() => _industry = value);
              },
            ),
            const SizedBox(height: 16),

            DropdownButtonFormField<String>(
              initialValue: _stage,
              decoration: const InputDecoration(
                labelText: 'Startup Stage',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.trending_up),
              ),
              items: ['Pre-seed', 'Seed', 'Series A', 'Series B', 'Series C+', 'Bootstrapped']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (value) {
                if (value != null) setState(() => _stage = value);
              },
            ),
            const SizedBox(height: 16),

            DropdownButtonFormField<String>(
              initialValue: _country,
              decoration: const InputDecoration(
                labelText: 'Country',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.public),
              ),
              items: ['United States', 'United Kingdom', 'Canada', 'Australia', 'India', 'Other']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (value) {
                if (value != null) setState(() => _country = value);
              },
            ),

            const SizedBox(height: 36),
            CustomButton(
              text: 'Continue',
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }
}
